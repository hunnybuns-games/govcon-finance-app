import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../types';
import { generateSessionToken } from './auth';

export const SESSION_COOKIE = 'gcf_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export async function createSession(db: D1Database, userId: string): Promise<string> {
	const token = generateSessionToken();
	const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
	await db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').bind(token, userId, expiresAt).run();
	return token;
}

export function setSessionCookie(c: Context<AppEnv>, token: string) {
	setCookie(c, SESSION_COOKIE, token, {
		httpOnly: true,
		secure: true,
		sameSite: 'Lax',
		path: '/',
		maxAge: SESSION_TTL_MS / 1000,
	});
}

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
	const token = getCookie(c, SESSION_COOKIE);
	if (!token) return c.json({ error: 'Not authenticated' }, 401);

	const row = await c.env.DB.prepare(
		`SELECT sessions.user_id as userId, sessions.expires_at as expiresAt, users.role as role
		 FROM sessions JOIN users ON users.id = sessions.user_id
		 WHERE sessions.id = ?`,
	)
		.bind(token)
		.first<{ userId: string; expiresAt: string; role: string }>();

	if (!row || new Date(row.expiresAt).getTime() < Date.now()) {
		deleteCookie(c, SESSION_COOKIE, { path: '/' });
		return c.json({ error: 'Session expired' }, 401);
	}

	c.set('userId', row.userId);
	c.set('userRole', row.role);
	await next();
});
