import { Hono } from 'hono';
import { z } from 'zod';
import { generateId } from '../lib/auth';
import { requireManager } from '../lib/authz';
import { toDollars } from '../lib/money';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

type InvoiceRow = {
	id: string;
	contract_id: string;
	invoice_number: string;
	period_start: string;
	period_end: string;
	status: string;
	labor_total_cents: number;
	expense_total_cents: number;
	indirect_total_cents: number;
	total_cents: number;
	issued_date: string | null;
	due_date: string | null;
	paid_date: string | null;
	notes: string | null;
	created_at: string;
};

type LineItemRow = {
	id: string;
	invoice_id: string;
	line_type: string;
	description: string;
	quantity: number | null;
	rate_cents: number | null;
	amount_cents: number;
};

function serializeInvoice(row: InvoiceRow) {
	return {
		id: row.id,
		contractId: row.contract_id,
		invoiceNumber: row.invoice_number,
		periodStart: row.period_start,
		periodEnd: row.period_end,
		status: row.status,
		laborTotal: toDollars(row.labor_total_cents),
		expenseTotal: toDollars(row.expense_total_cents),
		indirectTotal: toDollars(row.indirect_total_cents),
		total: toDollars(row.total_cents),
		issuedDate: row.issued_date,
		dueDate: row.due_date,
		paidDate: row.paid_date,
		notes: row.notes,
		createdAt: row.created_at,
	};
}

function serializeLineItem(row: LineItemRow) {
	return {
		id: row.id,
		invoiceId: row.invoice_id,
		lineType: row.line_type,
		description: row.description,
		quantity: row.quantity,
		rate: row.rate_cents != null ? toDollars(row.rate_cents) : null,
		amount: toDollars(row.amount_cents),
	};
}

app.get('/', async (c) => {
	const contractId = c.req.query('contractId');
	let query = 'SELECT * FROM invoices WHERE 1=1';
	const binds: string[] = [];
	if (contractId) {
		query += ' AND contract_id = ?';
		binds.push(contractId);
	}
	query += ' ORDER BY created_at DESC';
	const { results } = await c.env.DB.prepare(query)
		.bind(...binds)
		.all<InvoiceRow>();
	return c.json(results.map(serializeInvoice));
});

app.get('/:id', async (c) => {
	const row = await c.env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(c.req.param('id')).first<InvoiceRow>();
	if (!row) return c.json({ error: 'Not found' }, 404);
	const { results: lineItems } = await c.env.DB.prepare('SELECT * FROM invoice_line_items WHERE invoice_id = ? ORDER BY line_type ASC')
		.bind(c.req.param('id'))
		.all<LineItemRow>();
	return c.json({ ...serializeInvoice(row), lineItems: lineItems.map(serializeLineItem) });
});

const generateSchema = z.object({
	contractId: z.string().uuid(),
	periodStart: z.string().min(1),
	periodEnd: z.string().min(1),
});

app.post('/generate', requireManager, async (c) => {
	const parsed = generateSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const { contractId, periodStart, periodEnd } = parsed.data;

	const contract = await c.env.DB.prepare('SELECT id, contract_number FROM contracts WHERE id = ?')
		.bind(contractId)
		.first<{ id: string; contract_number: string | null }>();
	if (!contract) return c.json({ error: 'Contract not found' }, 404);

	// Direct labor: approved timesheet entries charged to this contract within the period.
	const { results: laborRows } = await c.env.DB.prepare(
		`SELECT e.hours as hours, emp.pay_type as pay_type, emp.annual_salary_cents as annual_salary_cents,
		        emp.hourly_rate_cents as hourly_rate_cents, emp.standard_hours_per_week as standard_hours_per_week
		 FROM timesheet_entries e
		 JOIN timesheets t ON t.id = e.timesheet_id
		 JOIN employees emp ON emp.id = t.employee_id
		 WHERE e.contract_id = ? AND t.status = 'approved' AND e.entry_date >= ? AND e.entry_date <= ?`,
	)
		.bind(contractId, periodStart, periodEnd)
		.all<{
			hours: number;
			pay_type: string;
			annual_salary_cents: number | null;
			hourly_rate_cents: number | null;
			standard_hours_per_week: number;
		}>();

	let laborTotalCents = 0;
	let totalHours = 0;
	for (const r of laborRows) {
		const hourlyCents =
			r.pay_type === 'hourly'
				? (r.hourly_rate_cents ?? 0)
				: (r.annual_salary_cents ?? 0) / (r.standard_hours_per_week * 52);
		laborTotalCents += hourlyCents * r.hours;
		totalHours += r.hours;
	}
	laborTotalCents = Math.round(laborTotalCents);

	// Un-invoiced, approved, billable expenses in the period.
	const { results: expenseRows } = await c.env.DB.prepare(
		`SELECT id, description, amount_cents FROM expenses
		 WHERE contract_id = ? AND status = 'approved' AND billable = 1 AND expense_date >= ? AND expense_date <= ?`,
	)
		.bind(contractId, periodStart, periodEnd)
		.all<{ id: string; description: string; amount_cents: number }>();
	const expenseTotalCents = expenseRows.reduce((sum, r) => sum + r.amount_cents, 0);

	// Indirect rates effective for the period's fiscal year (falls back to the most recent prior year on file).
	const fiscalYear = new Date(periodStart).getFullYear();
	const { results: rateRows } = await c.env.DB.prepare(
		`SELECT rate_type, rate FROM indirect_rate_pools
		 WHERE fiscal_year = (SELECT MAX(fiscal_year) FROM indirect_rate_pools WHERE fiscal_year <= ?)`,
	)
		.bind(fiscalYear)
		.all<{ rate_type: string; rate: number }>();
	const rates: Record<string, number> = {};
	for (const r of rateRows) rates[r.rate_type] = r.rate;
	const fringeRate = rates.fringe ?? 0;
	const overheadRate = rates.overhead ?? 0;
	const gAndARate = rates.g_and_a ?? 0;

	const burdenedLaborCents = Math.round(laborTotalCents * (1 + fringeRate) * (1 + overheadRate));
	const laborBurdenCents = burdenedLaborCents - laborTotalCents;
	const gAndABaseCents = burdenedLaborCents + expenseTotalCents;
	const gAndACents = Math.round(gAndABaseCents * gAndARate);
	const indirectTotalCents = laborBurdenCents + gAndACents;
	const totalCents = laborTotalCents + indirectTotalCents + expenseTotalCents;

	const countRow = await c.env.DB.prepare('SELECT COUNT(*) as n FROM invoices WHERE contract_id = ?')
		.bind(contractId)
		.first<{ n: number }>();
	const invoiceNumber = `${contract.contract_number ?? 'INV'}-${String((countRow?.n ?? 0) + 1).padStart(4, '0')}`;

	const invoiceId = generateId();
	await c.env.DB.prepare(
		`INSERT INTO invoices (id, contract_id, invoice_number, period_start, period_end, labor_total_cents, expense_total_cents, indirect_total_cents, total_cents, issued_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'))`,
	)
		.bind(invoiceId, contractId, invoiceNumber, periodStart, periodEnd, laborTotalCents, expenseTotalCents, indirectTotalCents, totalCents)
		.run();

	const lineItemInserts: Array<Promise<unknown>> = [];
	if (totalHours > 0) {
		lineItemInserts.push(
			c.env.DB.prepare(
				`INSERT INTO invoice_line_items (id, invoice_id, line_type, description, quantity, rate_cents, amount_cents) VALUES (?, ?, 'labor', ?, ?, ?, ?)`,
			)
				.bind(
					generateId(),
					invoiceId,
					'Direct labor',
					totalHours,
					Math.round(laborTotalCents / totalHours),
					laborTotalCents,
				)
				.run(),
		);
	}
	if (laborBurdenCents > 0) {
		lineItemInserts.push(
			c.env.DB.prepare(
				`INSERT INTO invoice_line_items (id, invoice_id, line_type, description, amount_cents) VALUES (?, ?, 'indirect', ?, ?)`,
			)
				.bind(generateId(), invoiceId, `Fringe (${(fringeRate * 100).toFixed(1)}%) & Overhead (${(overheadRate * 100).toFixed(1)}%)`, laborBurdenCents)
				.run(),
		);
	}
	if (gAndACents > 0) {
		lineItemInserts.push(
			c.env.DB.prepare(
				`INSERT INTO invoice_line_items (id, invoice_id, line_type, description, amount_cents) VALUES (?, ?, 'indirect', ?, ?)`,
			)
				.bind(generateId(), invoiceId, `G&A (${(gAndARate * 100).toFixed(1)}%)`, gAndACents)
				.run(),
		);
	}
	for (const expense of expenseRows) {
		lineItemInserts.push(
			c.env.DB.prepare(
				`INSERT INTO invoice_line_items (id, invoice_id, line_type, description, amount_cents) VALUES (?, ?, 'expense', ?, ?)`,
			)
				.bind(generateId(), invoiceId, expense.description, expense.amount_cents)
				.run(),
		);
	}
	await Promise.all(lineItemInserts);

	if (expenseRows.length > 0) {
		const ids = expenseRows.map((e) => e.id);
		await c.env.DB.prepare(`UPDATE expenses SET status = 'invoiced' WHERE id IN (${ids.map(() => '?').join(',')})`)
			.bind(...ids)
			.run();
	}

	const row = await c.env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(invoiceId).first<InvoiceRow>();
	return c.json(serializeInvoice(row!), 201);
});

const statusSchema = z.object({
	status: z.enum(['draft', 'sent', 'paid', 'overdue']),
});

app.patch('/:id/status', requireManager, async (c) => {
	const parsed = statusSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

	const existing = await c.env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(c.req.param('id')).first<InvoiceRow>();
	if (!existing) return c.json({ error: 'Not found' }, 404);

	const paidDate = parsed.data.status === 'paid' ? new Date().toISOString().slice(0, 10) : existing.paid_date;
	await c.env.DB.prepare('UPDATE invoices SET status = ?, paid_date = ? WHERE id = ?')
		.bind(parsed.data.status, paidDate, existing.id)
		.run();

	const row = await c.env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(existing.id).first<InvoiceRow>();
	return c.json(serializeInvoice(row!));
});

export default app;
