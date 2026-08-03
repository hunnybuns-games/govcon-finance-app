import { Hono } from 'hono';
import { z } from 'zod';
import { generateId } from '../lib/auth';
import { requireManager } from '../lib/authz';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

const rateSchema = z.object({
	name: z.string().trim().min(1),
	rateType: z.enum(['fringe', 'overhead', 'g_and_a', 'material_handling']),
	rate: z.number().min(0).max(5),
	fiscalYear: z.number().int(),
	effectiveDate: z.string().min(1),
});

type RateRow = {
	id: string;
	name: string;
	rate_type: string;
	rate: number;
	fiscal_year: number;
	effective_date: string;
	created_at: string;
};

function serialize(row: RateRow) {
	return {
		id: row.id,
		name: row.name,
		rateType: row.rate_type,
		rate: row.rate,
		fiscalYear: row.fiscal_year,
		effectiveDate: row.effective_date,
		createdAt: row.created_at,
	};
}

app.get('/', async (c) => {
	const { results } = await c.env.DB.prepare('SELECT * FROM indirect_rate_pools ORDER BY fiscal_year DESC, rate_type ASC').all<RateRow>();
	return c.json(results.map(serialize));
});

app.post('/', requireManager, async (c) => {
	const parsed = rateSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;
	const id = generateId();

	await c.env.DB.prepare(
		`INSERT INTO indirect_rate_pools (id, name, rate_type, rate, fiscal_year, effective_date) VALUES (?, ?, ?, ?, ?, ?)`,
	)
		.bind(id, d.name, d.rateType, d.rate, d.fiscalYear, d.effectiveDate)
		.run();

	const row = await c.env.DB.prepare('SELECT * FROM indirect_rate_pools WHERE id = ?').bind(id).first<RateRow>();
	return c.json(serialize(row!), 201);
});

app.delete('/:id', requireManager, async (c) => {
	await c.env.DB.prepare('DELETE FROM indirect_rate_pools WHERE id = ?').bind(c.req.param('id')).run();
	return c.json({ ok: true });
});

export default app;
