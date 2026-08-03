import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../types';

export const MANAGER_ROLES = ['admin', 'manager'] as const;

export const requireManager = createMiddleware<AppEnv>(async (c, next) => {
	if (!MANAGER_ROLES.includes(c.get('userRole') as (typeof MANAGER_ROLES)[number])) {
		return c.json({ error: 'Managers only' }, 403);
	}
	await next();
});

export async function getOwnEmployeeId(db: D1Database, userId: string): Promise<string | null> {
	const row = await db.prepare('SELECT id FROM employees WHERE user_id = ?').bind(userId).first<{ id: string }>();
	return row?.id ?? null;
}
