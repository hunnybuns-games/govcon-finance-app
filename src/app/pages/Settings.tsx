import { useEffect, useState, type FormEvent } from 'react';
import { Button, Card, EmptyState, Field, Input, Select } from '../components/ui';
import { api, ApiError } from '../lib/api';
import type { RatePool } from '../lib/types';

const RATE_TYPE_LABELS: Record<RatePool['rateType'], string> = {
	fringe: 'Fringe',
	overhead: 'Overhead',
	g_and_a: 'G&A',
	material_handling: 'Material Handling',
};

export function Settings() {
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
		<div className="space-y-6">
			<h1 className="text-2xl font-bold text-gray-900">Settings</h1>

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
		</div>
	);
}
