import { Hono } from 'hono';
import { z } from 'zod';
import { generateId } from '../lib/auth';
import type { AppEnv } from '../types';

const app = new Hono<AppEnv>();

app.get('/vapid-public-key', (c) => c.json({ publicKey: c.env.VAPID_PUBLIC_KEY }));

const subscribeSchema = z.object({
	endpoint: z.string().url(),
	keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

app.post('/subscribe', async (c) => {
	const parsed = subscribeSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	const d = parsed.data;

	await c.env.DB.prepare(
		`INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
	)
		.bind(generateId(), c.get('userId'), d.endpoint, d.keys.p256dh, d.keys.auth)
		.run();

	return c.json({ ok: true }, 201);
});

const unsubscribeSchema = z.object({ endpoint: z.string().url() });

app.post('/unsubscribe', async (c) => {
	const parsed = unsubscribeSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
	await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?')
		.bind(parsed.data.endpoint, c.get('userId'))
		.run();
	return c.json({ ok: true });
});

export default app;
