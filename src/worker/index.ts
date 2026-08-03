import { Hono } from 'hono';
import { checkAndSendReminders } from './lib/reminders';
import { authMiddleware } from './lib/session';
import authRoutes from './routes/auth';
import contractsRoutes from './routes/contracts';
import dashboardRoutes from './routes/dashboard';
import employeesRoutes from './routes/employees';
import expensesRoutes from './routes/expenses';
import invoicesRoutes from './routes/invoices';
import pushRoutes from './routes/push';
import ratePoolsRoutes from './routes/ratePools';
import timesheetsRoutes from './routes/timesheets';
import type { AppEnv, Env } from './types';

const app = new Hono<AppEnv>();

app.route('/api/auth', authRoutes);

app.use('/api/*', authMiddleware);
app.route('/api/dashboard', dashboardRoutes);
app.route('/api/contracts', contractsRoutes);
app.route('/api/employees', employeesRoutes);
app.route('/api/timesheets', timesheetsRoutes);
app.route('/api/expenses', expensesRoutes);
app.route('/api/rate-pools', ratePoolsRoutes);
app.route('/api/invoices', invoicesRoutes);
app.route('/api/push', pushRoutes);

app.notFound((c) => c.env.ASSETS.fetch(c.req.raw));

export default {
	fetch: app.fetch,
	async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
		ctx.waitUntil(checkAndSendReminders(env));
	},
};
