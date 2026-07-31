import { Hono } from 'hono';
import { deleteCookie, getCookie } from 'hono/cookie';
import { z } from 'zod';
import { verifyPassword } from '../lib/auth';
import { authMiddleware, createSession, SESSION_COOKIE, setSessionCookie } from '../lib/session';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

const loginSchema = z.object({
	email: z.string().email(),
	password: z.string().min(1),
});

app.post('/login', async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = loginSchema.safeParse(body);
	if (!parsed.success) return c.json({ error: 'Invalid email or password' }, 400);

	const user = await c.env.DB.prepare('SELECT id, email, name, role, password_hash FROM users WHERE email = ?')
		.bind(parsed.data.email.toLowerCase())
		.first<{ id: string; email: string; name: string; role: string; password_hash: string }>();

	if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
		return c.json({ error: 'Invalid email or password' }, 401);
	}

	const token = await createSession(c.env.DB, user.id);
	setSessionCookie(c, token);

	return c.json({ id: user.id, email: user.email, name: user.name, role: user.role });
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
	const user = await c.env.DB.prepare('SELECT id, email, name, role FROM users WHERE id = ?')
		.bind(c.get('userId'))
		.first<{ id: string; email: string; name: string; role: string }>();
	if (!user) return c.json({ error: 'Not found' }, 404);
	return c.json(user);
});

export default app;
