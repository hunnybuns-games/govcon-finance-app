import { Hono } from 'hono';
import { z } from 'zod';
import { generateId, hashPassword } from '../lib/auth';
import { requireManager } from '../lib/authz';
import { isForeignKeyConstraintError } from '../lib/db-errors';
import { toCents, toDollars } from '../lib/money';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

const employeeSchema = z.object({
	name: z.string().trim().min(1),
	email: z.string().email().optional().nullable(),
	title: z.string().optional().nullable(),
	laborCategory: z.string().optional().nullable(),
	payType: z.enum(['salary', 'hourly']).default('salary'),
	annualSalary: z.number().nonnegative().optional().nullable(),
	hourlyRate: z.number().nonnegative().optional().nullable(),
	standardHoursPerWeek: z.number().positive().default(40),
	payPeriod: z.enum(['weekly', 'biweekly']).default('weekly'),
	status: z.enum(['active', 'inactive']).default('active'),
	hireDate: z.string().optional().nullable(),
});

type EmployeeRow = {
	id: string;
	user_id: string | null;
	name: string;
	email: string | null;
	title: string | null;
	labor_category: string | null;
	pay_type: string;
	annual_salary_cents: number | null;
	hourly_rate_cents: number | null;
	standard_hours_per_week: number;
	pay_period: string;
	status: string;
	hire_date: string | null;
	created_at: string;
};

function serialize(row: EmployeeRow) {
	return {
		id: row.id,
		userId: row.user_id,
		name: row.name,
		email: row.email,
		title: row.title,
		laborCategory: row.labor_category,
		payType: row.pay_type,
		annualSalary: row.annual_salary_cents != null ? toDollars(row.annual_salary_cents) : null,
		hourlyRate: row.hourly_rate_cents != null ? toDollars(row.hourly_rate_cents) : null,
		standardHoursPerWeek: row.standard_hours_per_week,
		payPeriod: row.pay_period,
		status: row.status,
		hireDate: row.hire_date,
		createdAt: row.created_at,
	};
}

app.get('/', async (c) => {
	const { results } = await c.env.DB.prepare('SELECT * FROM employees ORDER BY name ASC').all<EmployeeRow>();
	return c.json(results.map(serialize));
});

app.get('/:id', async (c) => {
	const row = await c.env.DB.prepare('SELECT * FROM employees WHERE id = ?').bind(c.req.param('id')).first<EmployeeRow>();
	if (!row) return c.json({ error: 'Not found' }, 404);
	return c.json(serialize(row));
});

app.post('/', requireManager, async (c) => {
	const parsed = employeeSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;
	const id = generateId();

	await c.env.DB.prepare(
		`INSERT INTO employees (id, name, email, title, labor_category, pay_type, annual_salary_cents, hourly_rate_cents, standard_hours_per_week, pay_period, status, hire_date)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(
			id,
			d.name,
			d.email ?? null,
			d.title ?? null,
			d.laborCategory ?? null,
			d.payType,
			d.annualSalary != null ? toCents(d.annualSalary) : null,
			d.hourlyRate != null ? toCents(d.hourlyRate) : null,
			d.standardHoursPerWeek,
			d.payPeriod,
			d.status,
			d.hireDate ?? null,
		)
		.run();

	const row = await c.env.DB.prepare('SELECT * FROM employees WHERE id = ?').bind(id).first<EmployeeRow>();
	return c.json(serialize(row!), 201);
});

app.patch('/:id', requireManager, async (c) => {
	const existing = await c.env.DB.prepare('SELECT * FROM employees WHERE id = ?').bind(c.req.param('id')).first<EmployeeRow>();
	if (!existing) return c.json({ error: 'Not found' }, 404);

	const parsed = employeeSchema.partial().safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;

	await c.env.DB.prepare(
		`UPDATE employees SET
			name = ?, email = ?, title = ?, labor_category = ?, pay_type = ?,
			annual_salary_cents = ?, hourly_rate_cents = ?, standard_hours_per_week = ?, pay_period = ?, status = ?, hire_date = ?, updated_at = datetime('now')
		 WHERE id = ?`,
	)
		.bind(
			d.name ?? existing.name,
			d.email !== undefined ? d.email : existing.email,
			d.title !== undefined ? d.title : existing.title,
			d.laborCategory !== undefined ? d.laborCategory : existing.labor_category,
			d.payType ?? existing.pay_type,
			d.annualSalary !== undefined ? (d.annualSalary != null ? toCents(d.annualSalary) : null) : existing.annual_salary_cents,
			d.hourlyRate !== undefined ? (d.hourlyRate != null ? toCents(d.hourlyRate) : null) : existing.hourly_rate_cents,
			d.standardHoursPerWeek ?? existing.standard_hours_per_week,
			d.payPeriod ?? existing.pay_period,
			d.status ?? existing.status,
			d.hireDate !== undefined ? d.hireDate : existing.hire_date,
			c.req.param('id'),
		)
		.run();

	const row = await c.env.DB.prepare('SELECT * FROM employees WHERE id = ?').bind(c.req.param('id')).first<EmployeeRow>();
	return c.json(serialize(row!));
});

app.delete('/:id', requireManager, async (c) => {
	try {
		await c.env.DB.prepare('DELETE FROM employees WHERE id = ?').bind(c.req.param('id')).run();
	} catch (err) {
		if (isForeignKeyConstraintError(err)) {
			return c.json({ error: 'This employee has timesheet history and can\'t be deleted. Set their status to inactive instead.' }, 409);
		}
		throw err;
	}
	return c.json({ ok: true });
});

const createLoginSchema = z.object({
	email: z.string().email(),
	password: z.string().min(8),
	role: z.enum(['manager', 'employee']).default('employee'),
});

app.post('/:id/create-login', async (c) => {
	if (c.get('userRole') !== 'admin') return c.json({ error: 'Admins only' }, 403);

	const employee = await c.env.DB.prepare('SELECT * FROM employees WHERE id = ?').bind(c.req.param('id')).first<EmployeeRow>();
	if (!employee) return c.json({ error: 'Not found' }, 404);
	if (employee.user_id) return c.json({ error: 'This employee already has a login' }, 409);

	const parsed = createLoginSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;

	const existingUser = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(d.email.toLowerCase()).first();
	if (existingUser) return c.json({ error: 'A user with that email already exists' }, 409);

	const userId = generateId();
	const passwordHash = await hashPassword(d.password);
	await c.env.DB.prepare('INSERT INTO users (id, email, password_hash, name, role) VALUES (?, ?, ?, ?, ?)')
		.bind(userId, d.email.toLowerCase(), passwordHash, employee.name, d.role)
		.run();
	await c.env.DB.prepare('UPDATE employees SET user_id = ? WHERE id = ?').bind(userId, employee.id).run();

	const row = await c.env.DB.prepare('SELECT * FROM employees WHERE id = ?').bind(employee.id).first<EmployeeRow>();
	return c.json(serialize(row!), 201);
});

export default app;
