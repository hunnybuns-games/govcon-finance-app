import { sendPush, type PushSubscription } from './vapid';
import type { Env } from '../types';

/**
 * Runs hourly (see wrangler.jsonc triggers.crons). For each user who has reminders enabled and
 * whose reminder hour matches the current UTC hour, checks whether they've logged any hours today;
 * if not, sends a payload-less push. Skips weekends and dedupes via last_reminder_sent_date so an
 * employee never gets more than one nudge per day even if the cron fires more than once in the hour.
 */
export async function checkAndSendReminders(env: Env): Promise<void> {
	const now = new Date();
	const dayOfWeek = now.getUTCDay(); // 0 = Sunday, 6 = Saturday
	if (dayOfWeek === 0 || dayOfWeek === 6) return;

	const hour = now.getUTCHours();
	const today = now.toISOString().slice(0, 10);

	const { results: candidates } = await env.DB.prepare(
		`SELECT u.id as user_id, e.id as employee_id
		 FROM users u
		 JOIN employees e ON e.user_id = u.id
		 WHERE u.reminder_enabled = 1 AND u.reminder_hour_utc = ?
		   AND (u.last_reminder_sent_date IS NULL OR u.last_reminder_sent_date != ?)
		   AND e.status = 'active'`,
	)
		.bind(hour, today)
		.all<{ user_id: string; employee_id: string }>();

	const privateJwk = JSON.parse(env.VAPID_PRIVATE_KEY_JWK) as JsonWebKey;

	for (const candidate of candidates) {
		try {
			const logged = await env.DB.prepare(
				`SELECT COALESCE(SUM(te.hours), 0) as total FROM timesheet_entries te
				 JOIN timesheets t ON t.id = te.timesheet_id
				 WHERE t.employee_id = ? AND te.entry_date = ?`,
			)
				.bind(candidate.employee_id, today)
				.first<{ total: number }>();

			if ((logged?.total ?? 0) > 0) continue;

			const { results: subs } = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?')
				.bind(candidate.user_id)
				.all<PushSubscription>();

			for (const sub of subs) {
				try {
					const result = await sendPush(sub, env.VAPID_PUBLIC_KEY, privateJwk, env.VAPID_SUBJECT);
					if (result.expired) {
						await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(sub.endpoint).run();
					}
				} catch (err) {
					// A single dead/unreachable endpoint shouldn't stop reminders going out to everyone else.
					console.error('push send failed', sub.endpoint, err);
				}
			}

			await env.DB.prepare('UPDATE users SET last_reminder_sent_date = ? WHERE id = ?').bind(today, candidate.user_id).run();
		} catch (err) {
			console.error('reminder check failed for user', candidate.user_id, err);
		}
	}
}
