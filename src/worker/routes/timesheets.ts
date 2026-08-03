import type { Context } from 'hono';
import { Hono } from 'hono';
import { z } from 'zod';
import { generateId } from '../lib/auth';
import { getOwnEmployeeId, MANAGER_ROLES, requireManager } from '../lib/authz';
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
	period_start_date: string;
	period_days: number;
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
		periodStartDate: row.period_start_date,
		periodDays: row.period_days,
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

/** Employees may only touch their own timesheets; admin/manager may touch anyone's. */
async function authorizeEmployee(c: Context<AppEnv>, employeeId: string): Promise<boolean> {
	if (MANAGER_ROLES.includes(c.get('userRole') as (typeof MANAGER_ROLES)[number])) return true;
	const ownId = await getOwnEmployeeId(c.env.DB, c.get('userId'));
	return ownId === employeeId;
}

app.get('/team-status', requireManager, async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT e.id as employee_id, e.name as employee_name, e.pay_period,
		        t.id as timesheet_id, t.period_start_date, t.period_days, t.status,
		        (SELECT COALESCE(SUM(hours), 0) FROM timesheet_entries WHERE timesheet_id = t.id) as total_hours
		 FROM employees e
		 LEFT JOIN timesheets t ON t.id = (
		   SELECT id FROM timesheets WHERE employee_id = e.id ORDER BY period_start_date DESC LIMIT 1
		 )
		 WHERE e.status = 'active'
		 ORDER BY e.name ASC`,
	).all<{
		employee_id: string;
		employee_name: string;
		pay_period: string;
		timesheet_id: string | null;
		period_start_date: string | null;
		period_days: number | null;
		status: string | null;
		total_hours: number;
	}>();

	return c.json(
		results.map((r) => ({
			employeeId: r.employee_id,
			employeeName: r.employee_name,
			payPeriod: r.pay_period,
			timesheetId: r.timesheet_id,
			periodStartDate: r.period_start_date,
			periodDays: r.period_days,
			status: r.status,
			totalHours: r.total_hours,
		})),
	);
});

app.get('/', async (c) => {
	const isManager = MANAGER_ROLES.includes(c.get('userRole') as (typeof MANAGER_ROLES)[number]);
	const ownEmployeeId = isManager ? null : await getOwnEmployeeId(c.env.DB, c.get('userId'));

	let employeeId = c.req.query('employeeId');
	if (!isManager) {
		if (employeeId && employeeId !== ownEmployeeId) return c.json({ error: 'Forbidden' }, 403);
		employeeId = ownEmployeeId ?? undefined;
	}
	const periodStartDate = c.req.query('periodStartDate');

	let query = 'SELECT * FROM timesheets WHERE 1=1';
	const binds: string[] = [];
	if (employeeId) {
		query += ' AND employee_id = ?';
		binds.push(employeeId);
	}
	if (periodStartDate) {
		query += ' AND period_start_date = ?';
		binds.push(periodStartDate);
	}
	query += ' ORDER BY period_start_date DESC';

	const { results } = await c.env.DB.prepare(query)
		.bind(...binds)
		.all<TimesheetRow>();
	return c.json(results.map(serializeHeader));
});

app.get('/:id', async (c) => {
	const header = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(c.req.param('id')).first<TimesheetRow>();
	if (!header) return c.json({ error: 'Not found' }, 404);
	if (!(await authorizeEmployee(c, header.employee_id))) return c.json({ error: 'Forbidden' }, 403);

	const { results: entries } = await c.env.DB.prepare('SELECT * FROM timesheet_entries WHERE timesheet_id = ? ORDER BY entry_date ASC')
		.bind(c.req.param('id'))
		.all<EntryRow>();
	return c.json({ ...serializeHeader(header), entries: entries.map(serializeEntry) });
});

app.post('/', async (c) => {
	const schema = z.object({ employeeId: z.string().uuid(), periodStartDate: z.string().min(1) });
	const parsed = schema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	if (!(await authorizeEmployee(c, parsed.data.employeeId))) return c.json({ error: 'Forbidden' }, 403);

	const existing = await c.env.DB.prepare('SELECT * FROM timesheets WHERE employee_id = ? AND period_start_date = ?')
		.bind(parsed.data.employeeId, parsed.data.periodStartDate)
		.first<TimesheetRow>();
	if (existing) return c.json(serializeHeader(existing));

	const employee = await c.env.DB.prepare('SELECT pay_period FROM employees WHERE id = ?')
		.bind(parsed.data.employeeId)
		.first<{ pay_period: string }>();
	if (!employee) return c.json({ error: 'Employee not found' }, 404);
	const periodDays = employee.pay_period === 'biweekly' ? 14 : 7;

	const id = generateId();
	await c.env.DB.prepare('INSERT INTO timesheets (id, employee_id, period_start_date, period_days) VALUES (?, ?, ?, ?)')
		.bind(id, parsed.data.employeeId, parsed.data.periodStartDate, periodDays)
		.run();
	const row = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(id).first<TimesheetRow>();
	return c.json(serializeHeader(row!), 201);
});

async function requireDraft(c: Context<AppEnv>, id: string) {
	const header = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(id).first<TimesheetRow>();
	if (!header) return { error: c.json({ error: 'Not found' }, 404) } as const;
	if (!(await authorizeEmployee(c, header.employee_id))) return { error: c.json({ error: 'Forbidden' }, 403) } as const;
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

	const totalHours = await c.env.DB.prepare('SELECT COALESCE(SUM(hours), 0) as total FROM timesheet_entries WHERE timesheet_id = ?')
		.bind(c.req.param('id'))
		.first<{ total: number }>();
	if ((totalHours?.total ?? 0) <= 0) return c.json({ error: 'Add at least one entry before submitting' }, 400);

	await c.env.DB.prepare(`UPDATE timesheets SET status = 'submitted', submitted_at = datetime('now') WHERE id = ?`)
		.bind(c.req.param('id'))
		.run();
	const row = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(c.req.param('id')).first<TimesheetRow>();
	return c.json(serializeHeader(row!));
});

app.post('/:id/approve', requireManager, async (c) => {
	const header = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(c.req.param('id')).first<TimesheetRow>();
	if (!header) return c.json({ error: 'Not found' }, 404);
	if (header.status !== 'submitted') return c.json({ error: 'Only submitted timesheets can be approved' }, 409);

	await c.env.DB.prepare(`UPDATE timesheets SET status = 'approved', approved_at = datetime('now'), approved_by = ? WHERE id = ?`)
		.bind(c.get('userId'), c.req.param('id'))
		.run();
	const row = await c.env.DB.prepare('SELECT * FROM timesheets WHERE id = ?').bind(c.req.param('id')).first<TimesheetRow>();
	return c.json(serializeHeader(row!));
});

app.post('/:id/reject', requireManager, async (c) => {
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
