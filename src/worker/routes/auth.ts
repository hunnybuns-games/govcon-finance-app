import { Hono } from 'hono';
import { deleteCookie, getCookie } from 'hono/cookie';
import { z } from 'zod';
import { verifyPassword } from '../lib/auth';
import { authMiddleware, createSession, SESSION_COOKIE, setSessionCookie } from '../lib/session';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

type UserRow = {
	id: string;
	email: string;
	name: string;
	role: string;
	reminder_enabled: number;
	reminder_hour_utc: number | null;
};

async function loadUser(db: D1Database, userId: string) {
	const user = await db
		.prepare('SELECT id, email, name, role, reminder_enabled, reminder_hour_utc FROM users WHERE id = ?')
		.bind(userId)
		.first<UserRow>();
	if (!user) return null;
	const employee = await db.prepare('SELECT id FROM employees WHERE user_id = ?').bind(userId).first<{ id: string }>();
	return {
		id: user.id,
		email: user.email,
		name: user.name,
		role: user.role,
		employeeId: employee?.id ?? null,
		reminderEnabled: !!user.reminder_enabled,
		reminderHourUtc: user.reminder_hour_utc,
	};
}

const loginSchema = z.object({
	email: z.string().email(),
	password: z.string().min(1),
});

app.post('/login', async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = loginSchema.safeParse(body);
	if (!parsed.success) return c.json({ error: 'Invalid email or password' }, 400);

	const user = await c.env.DB.prepare('SELECT id, password_hash FROM users WHERE email = ?')
		.bind(parsed.data.email.toLowerCase())
		.first<{ id: string; password_hash: string }>();

	if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
		return c.json({ error: 'Invalid email or password' }, 401);
	}

	const token = await createSession(c.env.DB, user.id);
	setSessionCookie(c, token);

	return c.json(await loadUser(c.env.DB, user.id));
});

app.post('/logout', async (c) => {
	const token = getCookie(c, SESSION_COOKIE);
	deleteCookie(c, SESSION_COOKIE, { path: '/' });
	if (token) {
		await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(token).run();
	}
	return c.json({ ok: true });
});

app.get('/me', authMiddleware, async (c) => {
	const user = await loadUser(c.env.DB, c.get('userId'));
	if (!user) return c.json({ error: 'Not found' }, 404);
	return c.json(user);
});

const reminderSchema = z.object({
	reminderEnabled: z.boolean(),
	reminderHourUtc: z.number().int().min(0).max(23).nullable(),
});

app.patch('/me/reminders', authMiddleware, async (c) => {
	const parsed = reminderSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

	await c.env.DB.prepare('UPDATE users SET reminder_enabled = ?, reminder_hour_utc = ? WHERE id = ?')
		.bind(parsed.data.reminderEnabled ? 1 : 0, parsed.data.reminderHourUtc, c.get('userId'))
		.run();

	return c.json(await loadUser(c.env.DB, c.get('userId')));
});

export default app;
