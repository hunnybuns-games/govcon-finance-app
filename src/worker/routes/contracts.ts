import { Hono } from 'hono';
import { z } from 'zod';
import { generateId } from '../lib/auth';
import { requireManager } from '../lib/authz';
import { isForeignKeyConstraintError } from '../lib/db-errors';
import { toCents, toDollars } from '../lib/money';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

const contractSchema = z.object({
	contractNumber: z.string().trim().optional().nullable(),
	name: z.string().trim().min(1),
	customer: z.string().trim().optional().nullable(),
	contractType: z.enum(['ffp', 't_and_m', 'cpff', 'cpif']).default('ffp'),
	status: z.enum(['active', 'closed', 'pending']).default('active'),
	totalValue: z.number().nonnegative().default(0),
	fundedValue: z.number().nonnegative().default(0),
	startDate: z.string().optional().nullable(),
	endDate: z.string().optional().nullable(),
	notes: z.string().optional().nullable(),
});

type ContractRow = {
	id: string;
	contract_number: string | null;
	name: string;
	customer: string | null;
	contract_type: string;
	status: string;
	total_value_cents: number;
	funded_value_cents: number;
	start_date: string | null;
	end_date: string | null;
	notes: string | null;
	created_at: string;
	updated_at: string;
};

function serialize(row: ContractRow) {
	return {
		id: row.id,
		contractNumber: row.contract_number,
		name: row.name,
		customer: row.customer,
		contractType: row.contract_type,
		status: row.status,
		totalValue: toDollars(row.total_value_cents),
		fundedValue: toDollars(row.funded_value_cents),
		startDate: row.start_date,
		endDate: row.end_date,
		notes: row.notes,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

app.get('/', async (c) => {
	const { results } = await c.env.DB.prepare('SELECT * FROM contracts ORDER BY created_at DESC').all<ContractRow>();
	return c.json(results.map(serialize));
});

app.get('/:id', async (c) => {
	const row = await c.env.DB.prepare('SELECT * FROM contracts WHERE id = ?').bind(c.req.param('id')).first<ContractRow>();
	if (!row) return c.json({ error: 'Not found' }, 404);
	return c.json(serialize(row));
});

app.post('/', requireManager, async (c) => {
	const parsed = contractSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;
	const id = generateId();

	await c.env.DB.prepare(
		`INSERT INTO contracts (id, contract_number, name, customer, contract_type, status, total_value_cents, funded_value_cents, start_date, end_date, notes)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(
			id,
			d.contractNumber ?? null,
			d.name,
			d.customer ?? null,
			d.contractType,
			d.status,
			toCents(d.totalValue),
			toCents(d.fundedValue),
			d.startDate ?? null,
			d.endDate ?? null,
			d.notes ?? null,
		)
		.run();

	const row = await c.env.DB.prepare('SELECT * FROM contracts WHERE id = ?').bind(id).first<ContractRow>();
	return c.json(serialize(row!), 201);
});

app.patch('/:id', requireManager, async (c) => {
	const existing = await c.env.DB.prepare('SELECT * FROM contracts WHERE id = ?').bind(c.req.param('id')).first<ContractRow>();
	if (!existing) return c.json({ error: 'Not found' }, 404);

	const parsed = contractSchema.partial().safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;

	await c.env.DB.prepare(
		`UPDATE contracts SET
			contract_number = ?, name = ?, customer = ?, contract_type = ?, status = ?,
			total_value_cents = ?, funded_value_cents = ?, start_date = ?, end_date = ?, notes = ?, updated_at = datetime('now')
		 WHERE id = ?`,
	)
		.bind(
			d.contractNumber !== undefined ? d.contractNumber : existing.contract_number,
			d.name ?? existing.name,
			d.customer !== undefined ? d.customer : existing.customer,
			d.contractType ?? existing.contract_type,
			d.status ?? existing.status,
			d.totalValue !== undefined ? toCents(d.totalValue) : existing.total_value_cents,
			d.fundedValue !== undefined ? toCents(d.fundedValue) : existing.funded_value_cents,
			d.startDate !== undefined ? d.startDate : existing.start_date,
			d.endDate !== undefined ? d.endDate : existing.end_date,
			d.notes !== undefined ? d.notes : existing.notes,
			c.req.param('id'),
		)
		.run();

	const row = await c.env.DB.prepare('SELECT * FROM contracts WHERE id = ?').bind(c.req.param('id')).first<ContractRow>();
	return c.json(serialize(row!));
});

app.delete('/:id', requireManager, async (c) => {
	try {
		await c.env.DB.prepare('DELETE FROM contracts WHERE id = ?').bind(c.req.param('id')).run();
	} catch (err) {
		if (isForeignKeyConstraintError(err)) {
			return c.json({ error: 'This contract has timesheets, expenses, or invoices on it and can\'t be deleted. Set its status to closed instead.' }, 409);
		}
		throw err;
	}
	return c.json({ ok: true });
});

export default app;
