import { useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, EmptyState, Field, formatMoney, Input, Modal, Select } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useIsManager } from '../lib/auth-context';
import type { Contract } from '../lib/types';

const CONTRACT_TYPE_LABELS: Record<Contract['contractType'], string> = {
	ffp: 'Firm Fixed Price',
	t_and_m: 'Time & Materials',
	cpff: 'Cost Plus Fixed Fee',
	cpif: 'Cost Plus Incentive Fee',
};

type FormState = {
	contractNumber: string;
	name: string;
	customer: string;
	contractType: Contract['contractType'];
	status: Contract['status'];
	totalValue: string;
	fundedValue: string;
	startDate: string;
	endDate: string;
	notes: string;
};

const emptyForm: FormState = {
	contractNumber: '',
	name: '',
	customer: '',
	contractType: 'ffp',
	status: 'active',
	totalValue: '',
	fundedValue: '',
	startDate: '',
	endDate: '',
	notes: '',
};

export function Contracts() {
	const isManager = useIsManager();
	const [contracts, setContracts] = useState<Contract[]>([]);
	const [loading, setLoading] = useState(true);
	const [editing, setEditing] = useState<Contract | null>(null);
	const [showModal, setShowModal] = useState(false);
	const [form, setForm] = useState<FormState>(emptyForm);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	function load() {
		setLoading(true);
		api
			.get<Contract[]>('/contracts')
			.then(setContracts)
			.finally(() => setLoading(false));
	}

	useEffect(load, []);

	function openCreate() {
		setEditing(null);
		setForm(emptyForm);
		setError(null);
		setShowModal(true);
	}

	function openEdit(contract: Contract) {
		setEditing(contract);
		setForm({
			contractNumber: contract.contractNumber ?? '',
			name: contract.name,
			customer: contract.customer ?? '',
			contractType: contract.contractType,
			status: contract.status,
			totalValue: String(contract.totalValue),
			fundedValue: String(contract.fundedValue),
			startDate: contract.startDate ?? '',
			endDate: contract.endDate ?? '',
			notes: contract.notes ?? '',
		});
		setError(null);
		setShowModal(true);
	}

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		setSaving(true);
		setError(null);
		const payload = {
			contractNumber: form.contractNumber || null,
			name: form.name,
			customer: form.customer || null,
			contractType: form.contractType,
			status: form.status,
			totalValue: Number(form.totalValue) || 0,
			fundedValue: Number(form.fundedValue) || 0,
			startDate: form.startDate || null,
			endDate: form.endDate || null,
			notes: form.notes || null,
		};
		try {
			if (editing) {
				await api.patch(`/contracts/${editing.id}`, payload);
			} else {
				await api.post('/contracts', payload);
			}
			setShowModal(false);
			load();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : 'Failed to save contract');
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete(id: string) {
		if (!confirm('Delete this contract? This cannot be undone.')) return;
		try {
			await api.delete(`/contracts/${id}`);
			load();
		} catch (err) {
			alert(err instanceof ApiError ? err.message : 'Failed to delete contract');
		}
	}

	return (
		<div className="space-y-6">
			<div className="flex items-center justify-between">
				<h1 className="text-2xl font-bold text-gray-900">Contracts</h1>
				{isManager && <Button onClick={openCreate}>New contract</Button>}
			</div>

			<Card className="p-0">
				{loading ? (
					<p className="p-5 text-sm text-gray-500">Loading…</p>
				) : contracts.length === 0 ? (
					<EmptyState message="No contracts yet. Add your first one to get started." />
				) : (
					<table className="w-full text-sm">
						<thead>
							<tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
								<th className="px-5 py-3 font-medium">Contract</th>
								<th className="px-5 py-3 font-medium">Customer</th>
								<th className="px-5 py-3 font-medium">Type</th>
								<th className="px-5 py-3 font-medium">Status</th>
								<th className="px-5 py-3 font-medium">Total value</th>
								<th className="px-5 py-3 font-medium">Period</th>
								{isManager && <th className="px-5 py-3" />}
							</tr>
						</thead>
						<tbody>
							{contracts.map((contract) => (
								<tr key={contract.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
									<td className="px-5 py-3">
										<p className="font-medium text-gray-900">{contract.name}</p>
										{contract.contractNumber && <p className="text-xs text-gray-500">{contract.contractNumber}</p>}
									</td>
									<td className="px-5 py-3 text-gray-600">{contract.customer ?? '—'}</td>
									<td className="px-5 py-3 text-gray-600">{CONTRACT_TYPE_LABELS[contract.contractType]}</td>
									<td className="px-5 py-3">
										<Badge status={contract.status} />
									</td>
									<td className="px-5 py-3 text-gray-800">{formatMoney(contract.totalValue)}</td>
									<td className="px-5 py-3 text-gray-500">
										{contract.startDate ?? '—'} → {contract.endDate ?? '—'}
									</td>
									{isManager && (
										<td className="px-5 py-3 text-right">
											<button onClick={() => openEdit(contract)} className="mr-3 text-xs font-medium text-accent">
												Edit
											</button>
											<button onClick={() => handleDelete(contract.id)} className="text-xs font-medium text-red-600">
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
				<Modal title={editing ? 'Edit contract' : 'New contract'} onClose={() => setShowModal(false)}>
					<form onSubmit={handleSubmit} className="space-y-4">
						<Field label="Contract name">
							<Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
						</Field>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Contract number">
								<Input value={form.contractNumber} onChange={(e) => setForm({ ...form, contractNumber: e.target.value })} />
							</Field>
							<Field label="Customer / prime">
								<Input value={form.customer} onChange={(e) => setForm({ ...form, customer: e.target.value })} />
							</Field>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Contract type">
								<Select value={form.contractType} onChange={(e) => setForm({ ...form, contractType: e.target.value as Contract['contractType'] })}>
									{Object.entries(CONTRACT_TYPE_LABELS).map(([value, label]) => (
										<option key={value} value={value}>
											{label}
										</option>
									))}
								</Select>
							</Field>
							<Field label="Status">
								<Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Contract['status'] })}>
									<option value="active">Active</option>
									<option value="pending">Pending</option>
									<option value="closed">Closed</option>
								</Select>
							</Field>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Total value ($)">
								<Input type="number" min="0" step="0.01" value={form.totalValue} onChange={(e) => setForm({ ...form, totalValue: e.target.value })} />
							</Field>
							<Field label="Funded value ($)">
								<Input type="number" min="0" step="0.01" value={form.fundedValue} onChange={(e) => setForm({ ...form, fundedValue: e.target.value })} />
							</Field>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Start date">
								<Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
							</Field>
							<Field label="End date">
								<Input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
							</Field>
						</div>
						<Field label="Notes">
							<Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
						</Field>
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
