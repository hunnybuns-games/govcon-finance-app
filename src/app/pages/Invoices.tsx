import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, EmptyState, Field, formatMoney, Input, Modal, Select } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useIsManager } from '../lib/auth-context';
import type { Contract, Invoice } from '../lib/types';

export function Invoices() {
	const isManager = useIsManager();
	const [invoices, setInvoices] = useState<Invoice[]>([]);
	const [contracts, setContracts] = useState<Contract[]>([]);
	const [loading, setLoading] = useState(true);
	const [showModal, setShowModal] = useState(false);
	const [contractId, setContractId] = useState('');
	const [periodStart, setPeriodStart] = useState('');
	const [periodEnd, setPeriodEnd] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [expanded, setExpanded] = useState<Invoice | null>(null);

	function load() {
		setLoading(true);
		api
			.get<Invoice[]>('/invoices')
			.then(setInvoices)
			.finally(() => setLoading(false));
	}

	useEffect(() => {
		load();
		api.get<Contract[]>('/contracts').then(setContracts);
	}, []);

	function openCreate() {
		setContractId(contracts[0]?.id ?? '');
		setPeriodStart('');
		setPeriodEnd('');
		setError(null);
		setShowModal(true);
	}

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		setSaving(true);
		setError(null);
		try {
			await api.post('/invoices/generate', { contractId, periodStart, periodEnd });
			setShowModal(false);
			load();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : 'Failed to generate invoice');
		} finally {
			setSaving(false);
		}
	}

	async function toggleExpand(invoice: Invoice) {
		if (expanded?.id === invoice.id) {
			setExpanded(null);
			return;
		}
		const full = await api.get<Invoice>(`/invoices/${invoice.id}`);
		setExpanded(full);
	}

	async function setStatus(id: string, status: Invoice['status']) {
		await api.patch(`/invoices/${id}/status`, { status });
		load();
		if (expanded?.id === id) {
			const full = await api.get<Invoice>(`/invoices/${id}`);
			setExpanded(full);
		}
	}

	const contractName = (id: string) => contracts.find((c) => c.id === id)?.name ?? '—';

	return (
		<div className="space-y-6">
			<div className="flex items-center justify-between">
				<h1 className="text-2xl font-bold text-gray-900">Invoices</h1>
				{isManager && <Button onClick={openCreate}>Generate invoice</Button>}
			</div>

			<Card className="p-0">
				{loading ? (
					<p className="p-5 text-sm text-gray-500">Loading…</p>
				) : invoices.length === 0 ? (
					<EmptyState message="No invoices yet. Generate one from approved timesheets and expenses." />
				) : (
					<table className="w-full text-sm">
						<thead>
							<tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
								<th className="px-5 py-3 font-medium">Invoice #</th>
								<th className="px-5 py-3 font-medium">Contract</th>
								<th className="px-5 py-3 font-medium">Period</th>
								<th className="px-5 py-3 font-medium">Total</th>
								<th className="px-5 py-3 font-medium">Status</th>
								<th className="px-5 py-3" />
							</tr>
						</thead>
						<tbody>
							{invoices.map((invoice) => (
								<Fragment key={invoice.id}>
									<tr className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
										<td className="px-5 py-3">
											<button onClick={() => toggleExpand(invoice)} className="font-medium text-accent">
												{invoice.invoiceNumber}
											</button>
										</td>
										<td className="px-5 py-3 text-gray-800">{contractName(invoice.contractId)}</td>
										<td className="px-5 py-3 text-gray-500">
											{invoice.periodStart} → {invoice.periodEnd}
										</td>
										<td className="px-5 py-3 text-gray-800">{formatMoney(invoice.total)}</td>
										<td className="px-5 py-3">
											<Badge status={invoice.status} />
										</td>
										<td className="px-5 py-3 text-right whitespace-nowrap">
											{isManager && invoice.status === 'draft' && (
												<button onClick={() => setStatus(invoice.id, 'sent')} className="text-xs font-medium text-accent">
													Mark sent
												</button>
											)}
											{isManager && invoice.status === 'sent' && (
												<button onClick={() => setStatus(invoice.id, 'paid')} className="text-xs font-medium text-accent">
													Mark paid
												</button>
											)}
										</td>
									</tr>
									{expanded?.id === invoice.id && (
										<tr className="bg-gray-50">
											<td colSpan={6} className="px-5 py-4">
												<div className="space-y-1 text-sm">
													{expanded.lineItems?.map((item) => (
														<div key={item.id} className="flex justify-between text-gray-600">
															<span>
																{item.description}
																{item.quantity != null && ` (${item.quantity} hrs)`}
															</span>
															<span>{formatMoney(item.amount)}</span>
														</div>
													))}
													<div className="mt-2 flex justify-between border-t border-gray-200 pt-2 font-semibold text-gray-900">
														<span>Total</span>
														<span>{formatMoney(expanded.total)}</span>
													</div>
												</div>
											</td>
										</tr>
									)}
								</Fragment>
							))}
						</tbody>
					</table>
				)}
			</Card>

			{showModal && (
				<Modal title="Generate invoice" onClose={() => setShowModal(false)}>
					<form onSubmit={handleSubmit} className="space-y-4">
						<Field label="Contract">
							<Select value={contractId} onChange={(e) => setContractId(e.target.value)} required>
								<option value="">Select…</option>
								{contracts.map((contract) => (
									<option key={contract.id} value={contract.id}>
										{contract.name}
									</option>
								))}
							</Select>
						</Field>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Period start">
								<Input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} required />
							</Field>
							<Field label="Period end">
								<Input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} required />
							</Field>
						</div>
						<p className="text-xs text-gray-500">
							Pulls approved timesheet hours and approved, billable, un-invoiced expenses in this date range, burdened by the current
							indirect rate pools.
						</p>
						{error && <p className="text-sm text-red-600">{error}</p>}
						<div className="flex justify-end gap-2 pt-2">
							<Button type="button" variant="secondary" onClick={() => setShowModal(false)}>
								Cancel
							</Button>
							<Button type="submit" disabled={saving}>
								{saving ? 'Generating…' : 'Generate'}
							</Button>
						</div>
					</form>
				</Modal>
			)}
		</div>
	);
}
