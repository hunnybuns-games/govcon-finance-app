import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../components/ui';
import { formatMoney } from '../components/ui';
import { api } from '../lib/api';
import type { DashboardSummary } from '../lib/types';

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
	return (
		<Card>
			<p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
			<p className="mt-1 text-2xl font-bold text-gray-900">{value}</p>
			{sub && <p className="mt-1 text-xs text-gray-500">{sub}</p>}
		</Card>
	);
}

export function Dashboard() {
	const [summary, setSummary] = useState<DashboardSummary | null>(null);

	useEffect(() => {
		api.get<DashboardSummary>('/dashboard').then(setSummary);
	}, []);

	if (!summary) return <p className="text-sm text-gray-500">Loading…</p>;

	return (
		<div className="space-y-6">
			<h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>

			<div className="grid grid-cols-2 gap-4 md:grid-cols-4">
				<StatCard label="Active contracts" value={String(summary.activeContracts)} sub={`${formatMoney(summary.totalContractValue)} total value`} />
				<StatCard label="Unbilled labor" value={formatMoney(summary.unbilledLaborValue)} sub="approved, not yet invoiced" />
				<StatCard label="Hours this week" value={summary.hoursThisWeek.toFixed(1)} />
				<StatCard
					label="Outstanding invoices"
					value={formatMoney(summary.outstandingInvoiceValue)}
					sub={`${summary.outstandingInvoiceCount} invoice(s)`}
				/>
			</div>

			<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
				<Card>
					<h2 className="mb-3 text-sm font-semibold text-gray-800">Needs your attention</h2>
					<ul className="space-y-2 text-sm">
						<li className="flex items-center justify-between">
							<span className="text-gray-600">Timesheets pending approval</span>
							<Link to="/timesheets" className="font-medium text-accent">
								{summary.pendingApprovals}
							</Link>
						</li>
						<li className="flex items-center justify-between">
							<span className="text-gray-600">Expenses pending review</span>
							<Link to="/expenses" className="font-medium text-accent">
								{summary.pendingExpenses}
							</Link>
						</li>
					</ul>
				</Card>

				<Card>
					<h2 className="mb-3 text-sm font-semibold text-gray-800">Contracts ending soon</h2>
					{summary.upcomingEndDates.length === 0 ? (
						<p className="text-sm text-gray-500">Nothing in the next 90 days.</p>
					) : (
						<ul className="space-y-2 text-sm">
							{summary.upcomingEndDates.map((contract) => (
								<li key={contract.id} className="flex items-center justify-between">
									<span className="text-gray-600">
										{contract.name} {contract.contractNumber && <span className="text-gray-400">({contract.contractNumber})</span>}
									</span>
									<span className="font-medium text-gray-800">{contract.endDate}</span>
								</li>
							))}
						</ul>
					)}
				</Card>
			</div>
		</div>
	);
}
