import { Hono } from 'hono';
import { z } from 'zod';
import { generateId } from '../lib/auth';
import { requireManager } from '../lib/authz';
import { toCents, toDollars } from '../lib/money';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

const expenseSchema = z.object({
	contractId: z.string().uuid(),
	employeeId: z.string().uuid().optional().nullable(),
	expenseDate: z.string().min(1),
	category: z.enum(['travel', 'materials', 'subcontractor', 'equipment', 'other']).default('other'),
	description: z.string().trim().min(1),
	amount: z.number().positive(),
	billable: z.boolean().default(true),
	status: z.enum(['pending', 'approved', 'rejected', 'invoiced']).default('pending'),
});

type ExpenseRow = {
	id: string;
	contract_id: string;
	employee_id: string | null;
	expense_date: string;
	category: string;
	description: string;
	amount_cents: number;
	billable: number;
	status: string;
	created_at: string;
};

function serialize(row: ExpenseRow) {
	return {
		id: row.id,
		contractId: row.contract_id,
		employeeId: row.employee_id,
		expenseDate: row.expense_date,
		category: row.category,
		description: row.description,
		amount: toDollars(row.amount_cents),
		billable: !!row.billable,
		status: row.status,
		createdAt: row.created_at,
	};
}

app.get('/', async (c) => {
	const contractId = c.req.query('contractId');
	let query = 'SELECT * FROM expenses WHERE 1=1';
	const binds: string[] = [];
	if (contractId) {
		query += ' AND contract_id = ?';
		binds.push(contractId);
	}
	query += ' ORDER BY expense_date DESC';
	const { results } = await c.env.DB.prepare(query)
		.bind(...binds)
		.all<ExpenseRow>();
	return c.json(results.map(serialize));
});

app.post('/', requireManager, async (c) => {
	const parsed = expenseSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;
	const id = generateId();

	await c.env.DB.prepare(
		`INSERT INTO expenses (id, contract_id, employee_id, expense_date, category, description, amount_cents, billable, status)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(id, d.contractId, d.employeeId ?? null, d.expenseDate, d.category, d.description, toCents(d.amount), d.billable ? 1 : 0, d.status)
		.run();

	const row = await c.env.DB.prepare('SELECT * FROM expenses WHERE id = ?').bind(id).first<ExpenseRow>();
	return c.json(serialize(row!), 201);
});

app.patch('/:id', requireManager, async (c) => {
	const existing = await c.env.DB.prepare('SELECT * FROM expenses WHERE id = ?').bind(c.req.param('id')).first<ExpenseRow>();
	if (!existing) return c.json({ error: 'Not found' }, 404);

	const parsed = expenseSchema.partial().safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;

	await c.env.DB.prepare(
		`UPDATE expenses SET contract_id = ?, employee_id = ?, expense_date = ?, category = ?, description = ?, amount_cents = ?, billable = ?, status = ? WHERE id = ?`,
	)
		.bind(
			d.contractId ?? existing.contract_id,
			d.employeeId !== undefined ? d.employeeId : existing.employee_id,
			d.expenseDate ?? existing.expense_date,
			d.category ?? existing.category,
			d.description ?? existing.description,
			d.amount !== undefined ? toCents(d.amount) : existing.amount_cents,
			d.billable !== undefined ? (d.billable ? 1 : 0) : existing.billable,
			d.status ?? existing.status,
			existing.id,
		)
		.run();

	const row = await c.env.DB.prepare('SELECT * FROM expenses WHERE id = ?').bind(existing.id).first<ExpenseRow>();
	return c.json(serialize(row!));
});

app.delete('/:id', requireManager, async (c) => {
	await c.env.DB.prepare('DELETE FROM expenses WHERE id = ?').bind(c.req.param('id')).run();
	return c.json({ ok: true });
});

export default app;
