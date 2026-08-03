import { useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, EmptyState, Field, formatMoney, Input, Modal, Select } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useIsManager } from '../lib/auth-context';
import type { Contract, Employee, Expense } from '../lib/types';

const CATEGORY_LABELS: Record<Expense['category'], string> = {
	travel: 'Travel',
	materials: 'Materials',
	subcontractor: 'Subcontractor',
	equipment: 'Equipment',
	other: 'Other',
};

type FormState = {
	contractId: string;
	employeeId: string;
	expenseDate: string;
	category: Expense['category'];
	description: string;
	amount: string;
	billable: boolean;
};

const emptyForm: FormState = {
	contractId: '',
	employeeId: '',
	expenseDate: new Date().toISOString().slice(0, 10),
	category: 'other',
	description: '',
	amount: '',
	billable: true,
};

export function Expenses() {
	const isManager = useIsManager();
	const [expenses, setExpenses] = useState<Expense[]>([]);
	const [contracts, setContracts] = useState<Contract[]>([]);
	const [employees, setEmployees] = useState<Employee[]>([]);
	const [loading, setLoading] = useState(true);
	const [showModal, setShowModal] = useState(false);
	const [form, setForm] = useState<FormState>(emptyForm);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	function load() {
		setLoading(true);
		api
			.get<Expense[]>('/expenses')
			.then(setExpenses)
			.finally(() => setLoading(false));
	}

	useEffect(() => {
		load();
		api.get<Contract[]>('/contracts').then(setContracts);
		api.get<Employee[]>('/employees').then(setEmployees);
	}, []);

	function openCreate() {
		setForm({ ...emptyForm, contractId: contracts[0]?.id ?? '' });
		setError(null);
		setShowModal(true);
	}

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		setSaving(true);
		setError(null);
		try {
			await api.post('/expenses', {
				contractId: form.contractId,
				employeeId: form.employeeId || null,
				expenseDate: form.expenseDate,
				category: form.category,
				description: form.description,
				amount: Number(form.amount),
				billable: form.billable,
			});
			setShowModal(false);
			load();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : 'Failed to save expense');
		} finally {
			setSaving(false);
		}
	}

	async function setStatus(id: string, status: Expense['status']) {
		await api.patch(`/expenses/${id}`, { status });
		load();
	}

	async function handleDelete(id: string) {
		if (!confirm('Delete this expense?')) return;
		await api.delete(`/expenses/${id}`);
		load();
	}

	const contractName = (id: string) => contracts.find((c) => c.id === id)?.name ?? '—';

	return (
		<div className="space-y-6">
			<div className="flex items-center justify-between">
				<h1 className="text-2xl font-bold text-gray-900">Expenses</h1>
				{isManager && <Button onClick={openCreate}>New expense</Button>}
			</div>

			<Card className="p-0">
				{loading ? (
					<p className="p-5 text-sm text-gray-500">Loading…</p>
				) : expenses.length === 0 ? (
					<EmptyState message="No expenses recorded yet." />
				) : (
					<table className="w-full text-sm">
						<thead>
							<tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
								<th className="px-5 py-3 font-medium">Date</th>
								<th className="px-5 py-3 font-medium">Contract</th>
								<th className="px-5 py-3 font-medium">Category</th>
								<th className="px-5 py-3 font-medium">Description</th>
								<th className="px-5 py-3 font-medium">Amount</th>
								<th className="px-5 py-3 font-medium">Status</th>
								{isManager && <th className="px-5 py-3" />}
							</tr>
						</thead>
						<tbody>
							{expenses.map((expense) => (
								<tr key={expense.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
									<td className="px-5 py-3 text-gray-600">{expense.expenseDate}</td>
									<td className="px-5 py-3 text-gray-800">{contractName(expense.contractId)}</td>
									<td className="px-5 py-3 text-gray-600">{CATEGORY_LABELS[expense.category]}</td>
									<td className="px-5 py-3 text-gray-800">{expense.description}</td>
									<td className="px-5 py-3 text-gray-800">{formatMoney(expense.amount)}</td>
									<td className="px-5 py-3">
										<Badge status={expense.status} />
									</td>
									{isManager && (
										<td className="px-5 py-3 text-right whitespace-nowrap">
											{expense.status === 'pending' && (
												<>
													<button onClick={() => setStatus(expense.id, 'approved')} className="mr-3 text-xs font-medium text-accent">
														Approve
													</button>
													<button onClick={() => setStatus(expense.id, 'rejected')} className="mr-3 text-xs font-medium text-red-600">
														Reject
													</button>
												</>
											)}
											<button onClick={() => handleDelete(expense.id)} className="text-xs font-medium text-gray-500">
												Delete
											</button>
										</td>
									)}
								</tr>
							))}
						</tbody>
					</table>
				)}
			</Card>

			{showModal && (
				<Modal title="New expense" onClose={() => setShowModal(false)}>
					<form onSubmit={handleSubmit} className="space-y-4">
						<Field label="Contract">
							<Select value={form.contractId} onChange={(e) => setForm({ ...form, contractId: e.target.value })} required>
								<option value="">Select…</option>
								{contracts.map((contract) => (
									<option key={contract.id} value={contract.id}>
										{contract.name}
									</option>
								))}
							</Select>
						</Field>
						<Field label="Employee (optional)">
							<Select value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
								<option value="">—</option>
								{employees.map((employee) => (
									<option key={employee.id} value={employee.id}>
										{employee.name}
									</option>
								))}
							</Select>
						</Field>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Date">
								<Input type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} required />
							</Field>
							<Field label="Category">
								<Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as Expense['category'] })}>
									{Object.entries(CATEGORY_LABELS).map(([value, label]) => (
										<option key={value} value={value}>
											{label}
										</option>
									))}
								</Select>
							</Field>
						</div>
						<Field label="Description">
							<Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required />
						</Field>
						<Field label="Amount ($)">
							<Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
						</Field>
						<label className="flex items-center gap-2 text-sm text-gray-700">
							<input type="checkbox" checked={form.billable} onChange={(e) => setForm({ ...form, billable: e.target.checked })} />
							Billable to customer
						</label>
						{error && <p className="text-sm text-red-600">{error}</p>}
						<div className="flex justify-end gap-2 pt-2">
							<Button type="button" variant="secondary" onClick={() => setShowModal(false)}>
								Cancel
							</Button>
							<Button type="submit" disabled={saving}>
								{saving ? 'Saving…' : 'Save'}
							</Button>
						</div>
					</form>
				</Modal>
			)}
		</div>
	);
}
