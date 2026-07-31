import { Hono } from 'hono';
import { toDollars } from '../lib/money';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

function startOfWeek(date: Date): string {
	const d = new Date(date);
	const day = (d.getDay() + 6) % 7; // Monday = 0
	d.setDate(d.getDate() - day);
	return d.toISOString().slice(0, 10);
}

app.get('/', async (c) => {
	const db = c.env.DB;

	const contractStats = await db
		.prepare(
			`SELECT COUNT(*) as activeCount, COALESCE(SUM(total_value_cents), 0) as totalValueCents, COALESCE(SUM(funded_value_cents), 0) as fundedValueCents
			 FROM contracts WHERE status = 'active'`,
		)
		.first<{ activeCount: number; totalValueCents: number; fundedValueCents: number }>();

	const laborCost = await db
		.prepare(
			`SELECT COALESCE(SUM(
				e.hours * CASE
					WHEN emp.pay_type = 'hourly' THEN COALESCE(emp.hourly_rate_cents, 0)
					ELSE COALESCE(emp.annual_salary_cents, 0) * 1.0 / (emp.standard_hours_per_week * 52)
				END
			 ), 0) as costCents
			 FROM timesheet_entries e
			 JOIN timesheets t ON t.id = e.timesheet_id
			 JOIN employees emp ON emp.id = t.employee_id
			 WHERE t.status = 'approved' AND e.contract_id IS NOT NULL`,
		)
		.first<{ costCents: number }>();

	const invoicedLabor = await db.prepare(`SELECT COALESCE(SUM(labor_total_cents), 0) as costCents FROM invoices`).first<{ costCents: number }>();

	const weekStart = startOfWeek(new Date());
	const weekEnd = new Date(weekStart);
	weekEnd.setDate(weekEnd.getDate() + 6);
	const hoursThisWeek = await db
		.prepare(`SELECT COALESCE(SUM(hours), 0) as hours FROM timesheet_entries WHERE entry_date >= ? AND entry_date <= ?`)
		.bind(weekStart, weekEnd.toISOString().slice(0, 10))
		.first<{ hours: number }>();

	const pendingApprovals = await db.prepare(`SELECT COUNT(*) as n FROM timesheets WHERE status = 'submitted'`).first<{ n: number }>();
	const pendingExpenses = await db.prepare(`SELECT COUNT(*) as n FROM expenses WHERE status = 'pending'`).first<{ n: number }>();

	const outstandingInvoices = await db
		.prepare(`SELECT COALESCE(SUM(total_cents), 0) as costCents, COUNT(*) as n FROM invoices WHERE status IN ('sent', 'overdue')`)
		.first<{ costCents: number; n: number }>();

	const { results: upcomingEndDates } = await db
		.prepare(
			`SELECT id, name, contract_number, end_date FROM contracts
			 WHERE status = 'active' AND end_date IS NOT NULL AND end_date <= date('now', '+90 days')
			 ORDER BY end_date ASC LIMIT 5`,
		)
		.all<{ id: string; name: string; contract_number: string | null; end_date: string }>();

	return c.json({
		activeContracts: contractStats?.activeCount ?? 0,
		totalContractValue: toDollars(contractStats?.totalValueCents ?? 0),
		totalFundedValue: toDollars(contractStats?.fundedValueCents ?? 0),
		unbilledLaborValue: toDollars((laborCost?.costCents ?? 0) - (invoicedLabor?.costCents ?? 0)),
		hoursThisWeek: hoursThisWeek?.hours ?? 0,
		pendingApprovals: pendingApprovals?.n ?? 0,
		pendingExpenses: pendingExpenses?.n ?? 0,
		outstandingInvoiceValue: toDollars(outstandingInvoices?.costCents ?? 0),
		outstandingInvoiceCount: outstandingInvoices?.n ?? 0,
		upcomingEndDates: upcomingEndDates.map((r) => ({
			id: r.id,
			name: r.name,
			contractNumber: r.contract_number,
			endDate: r.end_date,
		})),
	});
});

export default app;
