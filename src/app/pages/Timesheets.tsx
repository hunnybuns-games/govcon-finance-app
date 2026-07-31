import { useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, EmptyState, Field, Input, Select } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { INDIRECT_CATEGORIES, type Contract, type Employee, type IndirectCategory, type Timesheet, type TimesheetEntry } from '../lib/types';

function mondayOf(dateStr: string): string {
	const d = new Date(`${dateStr}T00:00:00`);
	const day = (d.getDay() + 6) % 7;
	d.setDate(d.getDate() - day);
	return d.toISOString().slice(0, 10);
}

function weekDates(weekStart: string): string[] {
	const dates: string[] = [];
	const d = new Date(`${weekStart}T00:00:00`);
	for (let i = 0; i < 7; i++) {
		const day = new Date(d);
		day.setDate(d.getDate() + i);
		dates.push(day.toISOString().slice(0, 10));
	}
	return dates;
}

const INDIRECT_LABELS: Record<IndirectCategory, string> = {
	overhead: 'Overhead',
	g_and_a: 'G&A',
	pto: 'PTO',
	holiday: 'Holiday',
	sick: 'Sick',
	business_development: 'Business Development',
};

export function Timesheets() {
	const { user } = useAuth();
	const [employees, setEmployees] = useState<Employee[]>([]);
	const [contracts, setContracts] = useState<Contract[]>([]);
	const [employeeId, setEmployeeId] = useState('');
	const [weekStart, setWeekStart] = useState(mondayOf(new Date().toISOString().slice(0, 10)));
	const [timesheet, setTimesheet] = useState<Timesheet | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [entryType, setEntryType] = useState<'direct' | 'indirect'>('direct');
	const [entryDate, setEntryDate] = useState('');
	const [entryContractId, setEntryContractId] = useState('');
	const [entryCategory, setEntryCategory] = useState<IndirectCategory>('overhead');
	const [entryHours, setEntryHours] = useState('8');
	const [entryNotes, setEntryNotes] = useState('');

	useEffect(() => {
		api.get<Employee[]>('/employees').then((list) => {
			setEmployees(list);
			if (list.length > 0) setEmployeeId((prev) => prev || list[0].id);
		});
		api.get<Contract[]>('/contracts').then((list) => setContracts(list.filter((c) => c.status === 'active')));
	}, []);

	async function loadTimesheet() {
		if (!employeeId) return;
		setLoading(true);
		setError(null);
		try {
			const header = await api.post<Timesheet>('/timesheets', { employeeId, weekStartDate: weekStart });
			const full = await api.get<Timesheet>(`/timesheets/${header.id}`);
			setTimesheet(full);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : 'Failed to load timesheet');
		} finally {
			setLoading(false);
		}
	}

	useEffect(() => {
		loadTimesheet();
		setEntryDate(weekStart);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [employeeId, weekStart]);

	async function refresh() {
		if (!timesheet) return;
		const full = await api.get<Timesheet>(`/timesheets/${timesheet.id}`);
		setTimesheet(full);
	}

	async function handleAddEntry(e: FormEvent) {
		e.preventDefault();
		if (!timesheet) return;
		setError(null);
		try {
			await api.post(`/timesheets/${timesheet.id}/entries`, {
				entryDate,
				contractId: entryType === 'direct' ? entryContractId : null,
				indirectCategory: entryType === 'indirect' ? entryCategory : null,
				hours: Number(entryHours),
				notes: entryNotes || null,
			});
			setEntryHours('8');
			setEntryNotes('');
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : 'Failed to add entry');
		}
	}

	async function handleDeleteEntry(entryId: string) {
		if (!timesheet) return;
		await api.delete(`/timesheets/${timesheet.id}/entries/${entryId}`);
		refresh();
	}

	async function handleSubmit() {
		if (!timesheet) return;
		await api.post(`/timesheets/${timesheet.id}/submit`);
		refresh();
	}

	async function handleApprove() {
		if (!timesheet) return;
		await api.post(`/timesheets/${timesheet.id}/approve`);
		refresh();
	}

	async function handleReject() {
		if (!timesheet) return;
		await api.post(`/timesheets/${timesheet.id}/reject`);
		refresh();
	}

	const contractName = (id: string | null) => (id ? (contracts.find((c) => c.id === id)?.name ?? '—') : null);
	const totalHours = timesheet?.entries?.reduce((sum, entry) => sum + entry.hours, 0) ?? 0;
	const editable = timesheet?.status === 'draft';

	return (
		<div className="space-y-6">
			<h1 className="text-2xl font-bold text-gray-900">Timesheets</h1>

			<Card>
				<div className="flex flex-wrap items-end gap-4">
					<Field label="Employee">
						<Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="min-w-[200px]">
							{employees.map((employee) => (
								<option key={employee.id} value={employee.id}>
									{employee.name}
								</option>
							))}
						</Select>
					</Field>
					<Field label="Week starting (Monday)">
						<Input type="date" value={weekStart} onChange={(e) => setWeekStart(mondayOf(e.target.value))} />
					</Field>
					{timesheet && (
						<div className="pb-1.5">
							<Badge status={timesheet.status} />
						</div>
					)}
				</div>
			</Card>

			{loading && <p className="text-sm text-gray-500">Loading…</p>}
			{error && <p className="text-sm text-red-600">{error}</p>}

			{timesheet && (
				<>
					<Card className="p-0">
						{!timesheet.entries || timesheet.entries.length === 0 ? (
							<EmptyState message="No hours logged for this week yet." />
						) : (
							<table className="w-full text-sm">
								<thead>
									<tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
										<th className="px-5 py-3 font-medium">Date</th>
										<th className="px-5 py-3 font-medium">Charged to</th>
										<th className="px-5 py-3 font-medium">Hours</th>
										<th className="px-5 py-3 font-medium">Notes</th>
										{editable && <th className="px-5 py-3" />}
									</tr>
								</thead>
								<tbody>
									{timesheet.entries.map((entry: TimesheetEntry) => (
										<tr key={entry.id} className="border-b border-gray-100 last:border-0">
											<td className="px-5 py-3 text-gray-600">{entry.entryDate}</td>
											<td className="px-5 py-3 text-gray-800">
												{entry.contractId ? contractName(entry.contractId) : INDIRECT_LABELS[entry.indirectCategory as IndirectCategory]}
											</td>
											<td className="px-5 py-3 text-gray-800">{entry.hours}</td>
											<td className="px-5 py-3 text-gray-500">{entry.notes ?? '—'}</td>
											{editable && (
												<td className="px-5 py-3 text-right">
													<button onClick={() => handleDeleteEntry(entry.id)} className="text-xs font-medium text-red-600">
														Remove
													</button>
												</td>
											)}
										</tr>
									))}
								</tbody>
								<tfoot>
									<tr>
										<td className="px-5 py-3 font-semibold text-gray-900" colSpan={2}>
											Total
										</td>
										<td className="px-5 py-3 font-semibold text-gray-900">{totalHours}</td>
										<td colSpan={editable ? 2 : 1} />
									</tr>
								</tfoot>
							</table>
						)}
					</Card>

					{editable && (
						<Card>
							<h2 className="mb-3 text-sm font-semibold text-gray-800">Add an entry</h2>
							<form onSubmit={handleAddEntry} className="flex flex-wrap items-end gap-3">
								<Field label="Date">
									<Select value={entryDate} onChange={(e) => setEntryDate(e.target.value)}>
										{weekDates(weekStart).map((date) => (
											<option key={date} value={date}>
												{date}
											</option>
										))}
									</Select>
								</Field>
								<Field label="Type">
									<Select value={entryType} onChange={(e) => setEntryType(e.target.value as 'direct' | 'indirect')}>
										<option value="direct">Direct (contract)</option>
										<option value="indirect">Indirect</option>
									</Select>
								</Field>
								{entryType === 'direct' ? (
									<Field label="Contract">
										<Select value={entryContractId} onChange={(e) => setEntryContractId(e.target.value)} required className="min-w-[180px]">
											<option value="">Select…</option>
											{contracts.map((contract) => (
												<option key={contract.id} value={contract.id}>
													{contract.name}
												</option>
											))}
										</Select>
									</Field>
								) : (
									<Field label="Category">
										<Select value={entryCategory} onChange={(e) => setEntryCategory(e.target.value as IndirectCategory)}>
											{INDIRECT_CATEGORIES.map((cat) => (
												<option key={cat} value={cat}>
													{INDIRECT_LABELS[cat]}
												</option>
											))}
										</Select>
									</Field>
								)}
								<Field label="Hours">
									<Input type="number" min="0" max="24" step="0.25" value={entryHours} onChange={(e) => setEntryHours(e.target.value)} className="w-24" />
								</Field>
								<Field label="Notes">
									<Input value={entryNotes} onChange={(e) => setEntryNotes(e.target.value)} className="min-w-[160px]" />
								</Field>
								<Button type="submit">Add</Button>
							</form>
						</Card>
					)}

					<div className="flex gap-2">
						{timesheet.status === 'draft' && (
							<Button onClick={handleSubmit} disabled={totalHours === 0}>
								Submit for approval
							</Button>
						)}
						{timesheet.status === 'submitted' && user?.role !== 'employee' && (
							<>
								<Button onClick={handleApprove}>Approve</Button>
								<Button variant="secondary" onClick={handleReject}>
									Send back
								</Button>
							</>
						)}
					</div>
				</>
			)}
		</div>
	);
}
