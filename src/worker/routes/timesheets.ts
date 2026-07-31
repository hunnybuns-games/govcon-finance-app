import type { Context } from 'hono';
import { Hono } from 'hono';
import { z } from 'zod';
import { generateId } from '../lib/auth';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

const INDIRECT_CATEGORIES = ['overhead', 'g_and_a', 'pto', 'holiday', 'sick', 'business_development'] as const;

const entryBaseSchema = z.object({
	entryDate: z.string().min(1),
	contractId: z.string().uuid().optional().nullable(),
	indirectCategory: z.enum(INDIRECT_CATEGORIES).optional().nullable(),
	hours: z.number().min(0).max(24),
	notes: z.string().optional().nullable(),
});

const entrySchema = entryBaseSchema.refine((d) => (d.contractId != null) !== (d.indirectCategory != null), {
	message: 'Provide exactly one of contractId or indirectCategory',
});
const entryUpdateSchema = entryBaseSchema.partial();

type TimesheetRow = {
	id: string;
	employee_id: string;
	week_start_date: string;
	status: string;
	submitted_at: string | null;
	approved_at: string | null;
	approved_by: string | null;
	created_at: string;
};

type EntryRow = {
	id: string;
	timesheet_id: string;
	entry_date: string;
	contract_id: string | null;
	indirect_category: string | null;
	hours: number;
	notes: string | null;
};

function serializeHeader(row: TimesheetRow) {
	return {
		id: row.id,
		employeeId: row.employee_id,
		weekStartDate: row.week_start_date,
		status: row.status,
		submittedAt: row.submitted_at,
		approvedAt: row.approved_at,
		approvedBy: row.approved_by,
		createdAt: row.created_at,
	};
}

function serializeEntry(row: EntryRow) {
	return {
		id: row.id,
		timesheetId: row.timesheet_id,
		entryDate: row.entry_date,
		contractId: row.contract_id,
		indirectCategory: row.indirect_category,
		hours: row.hours,
		notes: row.notes,
	};
}

app.get('/', async (c) => {
	const employeeId = c.req.query('employeeId');
	const weekStartDate = c.req.query('weekStartDate');

	let query = 'SELECT * FROM timesheets WHERE 1=1';
	const binds: string[] = [];
	if (employeeId) {
		query += ' AND employee_id = ?';
		binds.push(employeeId);
	}
	if (weekStartDate) {
		query += ' AND week_start_date = ?';
		binds.push(weekStartDate);
	}
	query += ' ORDER BY week_start_date DESC';

	const { results } = await c.env.DB.prepare(query)
		.bind(...binds)
		.all<TimesheetRow>();
	return c.json(results.map(serializeHeader));
});

app.get('/:id', async (c) => {
	const header = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(c.req.param('id')).first<TimesheetRow>();
	if (!header) return c.json({ error: 'Not found' }, 404);
	const { results: entries } = await c.env.DB.prepare('SELECT * FROM timesheet_entries WHERE timesheet_id = ? ORDER BY entry_date ASC')
		.bind(c.req.param('id'))
		.all<EntryRow>();
	return c.json({ ...serializeHeader(header), entries: entries.map(serializeEntry) });
});

app.post('/', async (c) => {
	const schema = z.object({ employeeId: z.string().uuid(), weekStartDate: z.string().min(1) });
	const parsed = schema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

	const existing = await c.env.DB.prepare('SELECT * FROM timesheets WHERE employee_id = ? AND week_start_date = ?')
		.bind(parsed.data.employeeId, parsed.data.weekStartDate)
		.first<TimesheetRow>();
	if (existing) return c.json(serializeHeader(existing));

	const id = generateId();
	await c.env.DB.prepare('INSERT INTO timesheets (id, employee_id, week_start_date) VALUES (?, ?, ?)')
		.bind(id, parsed.data.employeeId, parsed.data.weekStartDate)
		.run();
	const row = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(id).first<TimesheetRow>();
	return c.json(serializeHeader(row!), 201);
});

async function requireDraft(c: Context<AppEnv>, id: string) {
	const header = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(id).first<TimesheetRow>();
	if (!header) return { error: c.json({ error: 'Not found' }, 404) } as const;
	if (header.status !== 'draft') return { error: c.json({ error: 'Timesheet is not editable in its current status' }, 409) } as const;
	return { header } as const;
}

app.post('/:id/entries', async (c) => {
	const timesheetId = c.req.param('id');
	const gate = await requireDraft(c, timesheetId);
	if ('error' in gate) return gate.error;

	const parsed = entrySchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;
	const id = generateId();

	await c.env.DB.prepare(
		`INSERT INTO timesheet_entries (id, timesheet_id, entry_date, contract_id, indirect_category, hours, notes)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(id, timesheetId, d.entryDate, d.contractId ?? null, d.indirectCategory ?? null, d.hours, d.notes ?? null)
		.run();

	const row = await c.env.DB.prepare('SELECT * FROM timesheet_entries WHERE id = ?').bind(id).first<EntryRow>();
	return c.json(serializeEntry(row!), 201);
});

app.patch('/:id/entries/:entryId', async (c) => {
	const timesheetId = c.req.param('id');
	const gate = await requireDraft(c, timesheetId);
	if ('error' in gate) return gate.error;

	const parsed = entryUpdateSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;

	const existing = await c.env.DB.prepare('SELECT * FROM timesheet_entries WHERE id = ? AND timesheet_id = ?')
		.bind(c.req.param('entryId'), timesheetId)
		.first<EntryRow>();
	if (!existing) return c.json({ error: 'Not found' }, 404);

	await c.env.DB.prepare(
		`UPDATE timesheet_entries SET entry_date = ?, contract_id = ?, indirect_category = ?, hours = ?, notes = ? WHERE id = ?`,
	)
		.bind(
			d.entryDate ?? existing.entry_date,
			d.contractId !== undefined ? d.contractId : existing.contract_id,
			d.indirectCategory !== undefined ? d.indirectCategory : existing.indirect_category,
			d.hours ?? existing.hours,
			d.notes !== undefined ? d.notes : existing.notes,
			existing.id,
		)
		.run();

	const row = await c.env.DB.prepare('SELECT * FROM timesheet_entries WHERE id = ?').bind(existing.id).first<EntryRow>();
	return c.json(serializeEntry(row!));
});

app.delete('/:id/entries/:entryId', async (c) => {
	const gate = await requireDraft(c, c.req.param('id'));
	if ('error' in gate) return gate.error;
	await c.env.DB.prepare('DELETE FROM timesheet_entries WHERE id = ? AND timesheet_id = ?')
		.bind(c.req.param('entryId'), c.req.param('id'))
		.run();
	return c.json({ ok: true });
});

app.post('/:id/submit', async (c) => {
	const gate = await requireDraft(c, c.req.param('id'));
	if ('error' in gate) return gate.error;
	await c.env.DB.prepare(`UPDATE timesheets SET status = 'submitted', submitted_at = datetime('now') WHERE id = ?`)
		.bind(c.req.param('id'))
		.run();
	const row = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(c.req.param('id')).first<TimesheetRow>();
	return c.json(serializeHeader(row!));
});

app.post('/:id/approve', async (c) => {
	const header = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(c.req.param('id')).first<TimesheetRow>();
	if (!header) return c.json({ error: 'Not found' }, 404);
	if (header.status !== 'submitted') return c.json({ error: 'Only submitted timesheets can be approved' }, 409);

	await c.env.DB.prepare(`UPDATE timesheets SET status = 'approved', approved_at = datetime('now'), approved_by = ? WHERE id = ?`)
		.bind(c.get('userId'), c.req.param('id'))
		.run();
	const row = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(c.req.param('id')).first<TimesheetRow>();
	return c.json(serializeHeader(row!));
});

app.post('/:id/reject', async (c) => {
	const header = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(c.req.param('id')).first<TimesheetRow>();
	if (!header) return c.json({ error: 'Not found' }, 404);
	if (header.status !== 'submitted') return c.json({ error: 'Only submitted timesheets can be rejected' }, 409);

	await c.env.DB.prepare(`UPDATE timesheets SET status = 'draft', approved_at = NULL, approved_by = NULL WHERE id = ?`)
		.bind(c.req.param('id'))
		.run();
	const row = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(c.req.param('id')).first<TimesheetRow>();
	return c.json(serializeHeader(row!));
});

export default app;
