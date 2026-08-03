import { useEffect, useState, type FormEvent } from 'react';
import { Button, Card, EmptyState, Field, Input, Select } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { getCurrentSubscription, pushSupported, subscribeToPush, unsubscribeFromPush } from '../lib/push';
import type { RatePool } from '../lib/types';

const RATE_TYPE_LABELS: Record<RatePool['rateType'], string> = {
	fringe: 'Fringe',
	overhead: 'Overhead',
	g_and_a: 'G&A',
	material_handling: 'Material Handling',
};

function utcHourToLocalTime(hourUtc: number): string {
	const d = new Date();
	d.setUTCHours(hourUtc, 0, 0, 0);
	return `${String(d.getHours()).padStart(2, '0')}:00`;
}

function localTimeToUtcHour(time: string): number {
	const [h, m] = time.split(':').map(Number);
	const d = new Date();
	d.setHours(h, m, 0, 0);
	return d.getUTCHours();
}

function NotificationSettings() {
	const { user } = useAuth();
	const [enabled, setEnabled] = useState(user?.reminderEnabled ?? false);
	const [time, setTime] = useState(user?.reminderHourUtc != null ? utcHourToLocalTime(user.reminderHourUtc) : '16:00');
	const [subscribed, setSubscribed] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		getCurrentSubscription().then((sub) => setSubscribed(!!sub));
	}, []);

	if (!user?.employeeId) {
		return null; // no timesheet, no reminder to set
	}

	async function handleToggle(next: boolean) {
		setSaving(true);
		setError(null);
		try {
			if (next) {
				if (!pushSupported()) throw new Error('Push notifications are not supported in this browser');
				await subscribeToPush();
				setSubscribed(true);
			} else if (subscribed) {
				await unsubscribeFromPush();
				setSubscribed(false);
			}
			await api.patch('/auth/me/reminders', { reminderEnabled: next, reminderHourUtc: next ? localTimeToUtcHour(time) : null });
			setEnabled(next);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Failed to update reminder');
		} finally {
			setSaving(false);
		}
	}

	async function handleTimeChange(next: string) {
		setTime(next);
		if (!enabled) return;
		setSaving(true);
		try {
			await api.patch('/auth/me/reminders', { reminderEnabled: true, reminderHourUtc: localTimeToUtcHour(next) });
		} finally {
			setSaving(false);
		}
	}

	return (
		<Card>
			<h2 className="mb-1 text-sm font-semibold text-gray-800">Timesheet reminders</h2>
			<p className="mb-4 text-xs text-gray-500">
				Get a browser push notification on weekdays if you haven't logged any hours yet by a set time.
			</p>
			{!pushSupported() && <p className="mb-3 text-xs text-amber-700">This browser doesn't support push notifications.</p>}
			<div className="flex items-center gap-4">
				<label className="flex items-center gap-2 text-sm text-gray-700">
					<input type="checkbox" checked={enabled} disabled={saving} onChange={(e) => handleToggle(e.target.checked)} />
					Remind me
				</label>
				<Input type="time" value={time} disabled={!enabled || saving} onChange={(e) => handleTimeChange(e.target.value)} className="w-32" />
				<span className="text-xs text-gray-500">your local time, weekdays only</span>
			</div>
			{error && <p className="mt-2 text-sm text-red-600">{error}</p>}
		</Card>
	);
}

function RatePools() {
	const [rates, setRates] = useState<RatePool[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const [name, setName] = useState('');
	const [rateType, setRateType] = useState<RatePool['rateType']>('fringe');
	const [rate, setRate] = useState('');
	const [fiscalYear, setFiscalYear] = useState(String(new Date().getFullYear()));
	const [effectiveDate, setEffectiveDate] = useState('');

	function load() {
		setLoading(true);
		api
			.get<RatePool[]>('/rate-pools')
			.then(setRates)
			.finally(() => setLoading(false));
	}

	useEffect(load, []);

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		setSaving(true);
		setError(null);
		try {
			await api.post('/rate-pools', {
				name,
				rateType,
				rate: Number(rate) / 100,
				fiscalYear: Number(fiscalYear),
				effectiveDate,
			});
			setName('');
			setRate('');
			setEffectiveDate('');
			load();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : 'Failed to save rate');
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete(id: string) {
		if (!confirm('Delete this rate?')) return;
		await api.delete(`/rate-pools/${id}`);
		load();
	}

	return (
		<Card>
			<h2 className="mb-1 text-sm font-semibold text-gray-800">Indirect rate pools</h2>
			<p className="mb-4 text-xs text-gray-500">Provisional rates used to burden direct labor when generating invoices.</p>

			{loading ? (
				<p className="text-sm text-gray-500">Loading…</p>
			) : rates.length === 0 ? (
				<EmptyState message="No rates configured yet." />
			) : (
				<table className="mb-4 w-full text-sm">
					<thead>
						<tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
							<th className="py-2 font-medium">Name</th>
							<th className="py-2 font-medium">Type</th>
							<th className="py-2 font-medium">Rate</th>
							<th className="py-2 font-medium">Fiscal year</th>
							<th className="py-2 font-medium">Effective</th>
							<th className="py-2" />
						</tr>
					</thead>
					<tbody>
						{rates.map((r) => (
							<tr key={r.id} className="border-b border-gray-100 last:border-0">
								<td className="py-2 text-gray-800">{r.name}</td>
								<td className="py-2 text-gray-600">{RATE_TYPE_LABELS[r.rateType]}</td>
								<td className="py-2 text-gray-800">{(r.rate * 100).toFixed(1)}%</td>
								<td className="py-2 text-gray-600">{r.fiscalYear}</td>
								<td className="py-2 text-gray-500">{r.effectiveDate}</td>
								<td className="py-2 text-right">
									<button onClick={() => handleDelete(r.id)} className="text-xs font-medium text-red-600">
										Delete
									</button>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}

			<form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3 border-t border-gray-100 pt-4 md:grid-cols-5">
				<Field label="Name">
					<Input value={name} onChange={(e) => setName(e.target.value)} required />
				</Field>
				<Field label="Type">
					<Select value={rateType} onChange={(e) => setRateType(e.target.value as RatePool['rateType'])}>
						{Object.entries(RATE_TYPE_LABELS).map(([value, label]) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</Select>
				</Field>
				<Field label="Rate (%)">
					<Input type="number" min="0" max="500" step="0.1" value={rate} onChange={(e) => setRate(e.target.value)} required />
				</Field>
				<Field label="Fiscal year">
					<Input type="number" value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} required />
				</Field>
				<Field label="Effective date">
					<Input type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} required />
				</Field>
				<div className="col-span-2 md:col-span-5">
					{error && <p className="mb-2 text-sm text-red-600">{error}</p>}
					<Button type="submit" disabled={saving}>
						{saving ? 'Saving…' : 'Add rate'}
					</Button>
				</div>
			</form>
		</Card>
	);
}

export function Settings() {
	const { user } = useAuth();
	const isManager = user?.role === 'admin' || user?.role === 'manager';

	return (
		<div className="space-y-6">
			<h1 className="text-2xl font-bold text-gray-900">Settings</h1>
			<NotificationSettings />
			{isManager && <RatePools />}
		</div>
	);
}
