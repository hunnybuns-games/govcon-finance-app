-- GovCon Finance schema
-- SQLite (Cloudflare D1). All IDs are text UUIDs. Money stored in cents (INTEGER) to avoid float drift.

CREATE TABLE IF NOT EXISTS users (
	id TEXT PRIMARY KEY,
	email TEXT NOT NULL UNIQUE,
	password_hash TEXT NOT NULL,
	name TEXT NOT NULL,
	role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'manager', 'employee')),
	-- Daily-hours reminder preferences. reminder_hour_utc is computed client-side from the
	-- employee's local time picker, so it self-adjusts to whatever timezone they were in when
	-- they set it (does not auto-follow later DST shifts — acceptable for a v1 reminder).
	reminder_enabled INTEGER NOT NULL DEFAULT 0,
	reminder_hour_utc INTEGER,
	last_reminder_sent_date TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS contracts (
	id TEXT PRIMARY KEY,
	contract_number TEXT,
	name TEXT NOT NULL,
	customer TEXT,
	contract_type TEXT NOT NULL DEFAULT 'ffp' CHECK (contract_type IN ('ffp', 't_and_m', 'cpff', 'cpif')),
	status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed', 'pending')),
	total_value_cents INTEGER NOT NULL DEFAULT 0,
	funded_value_cents INTEGER NOT NULL DEFAULT 0,
	start_date TEXT,
	end_date TEXT,
	notes TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS employees (
	id TEXT PRIMARY KEY,
	user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
	name TEXT NOT NULL,
	email TEXT,
	title TEXT,
	labor_category TEXT,
	pay_type TEXT NOT NULL DEFAULT 'salary' CHECK (pay_type IN ('salary', 'hourly')),
	annual_salary_cents INTEGER,
	hourly_rate_cents INTEGER,
	standard_hours_per_week REAL NOT NULL DEFAULT 40,
	-- How often this employee submits a timesheet. Lives on the employee (payroll-level),
	-- not the contract, since one person can split a single period's hours across several
	-- contracts — the period has to be a property of the person, not any one contract.
	pay_period TEXT NOT NULL DEFAULT 'weekly' CHECK (pay_period IN ('weekly', 'biweekly')),
	status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
	hire_date TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS timesheets (
	id TEXT PRIMARY KEY,
	-- RESTRICT, not CASCADE: an employee with any timesheet history can't be deleted (only
	-- deactivated) so an already-invoiced timekeeping record can never be silently wiped out.
	employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
	period_start_date TEXT NOT NULL,
	-- Snapshot of the employee's pay_period length (7 or 14) at creation time, so a later change
	-- to the employee's cadence doesn't retroactively reshape an existing timesheet's date grid.
	period_days INTEGER NOT NULL DEFAULT 7 CHECK (period_days IN (7, 14)),
	status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'rejected')),
	submitted_at TEXT,
	approved_at TEXT,
	approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	UNIQUE (employee_id, period_start_date)
);
CREATE INDEX IF NOT EXISTS idx_timesheets_employee ON timesheets(employee_id);

-- Daily line items. contract_id set = direct labor charged to a contract.
-- contract_id null = indirect time (overhead, G&A, PTO, holiday, etc.), per DCAA total-time-accounting practice.
CREATE TABLE IF NOT EXISTS timesheet_entries (
	id TEXT PRIMARY KEY,
	timesheet_id TEXT NOT NULL REFERENCES timesheets(id) ON DELETE CASCADE,
	entry_date TEXT NOT NULL,
	contract_id TEXT REFERENCES contracts(id) ON DELETE RESTRICT,
	indirect_category TEXT CHECK (
		indirect_category IN ('overhead', 'g_and_a', 'pto', 'holiday', 'sick', 'business_development')
	),
	hours REAL NOT NULL CHECK (hours >= 0 AND hours <= 24),
	notes TEXT,
	CHECK (
		(contract_id IS NOT NULL AND indirect_category IS NULL)
		OR (contract_id IS NULL AND indirect_category IS NOT NULL)
	)
);
CREATE INDEX IF NOT EXISTS idx_entries_timesheet ON timesheet_entries(timesheet_id);
CREATE INDEX IF NOT EXISTS idx_entries_contract ON timesheet_entries(contract_id);

-- Provisional indirect rate pools (fringe, overhead, G&A) used to estimate/burden labor costs.
CREATE TABLE IF NOT EXISTS indirect_rate_pools (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	rate_type TEXT NOT NULL CHECK (rate_type IN ('fringe', 'overhead', 'g_and_a', 'material_handling')),
	rate REAL NOT NULL,
	fiscal_year INTEGER NOT NULL,
	effective_date TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expenses (
	id TEXT PRIMARY KEY,
	contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE RESTRICT,
	employee_id TEXT REFERENCES employees(id) ON DELETE SET NULL,
	expense_date TEXT NOT NULL,
	category TEXT NOT NULL DEFAULT 'other' CHECK (
		category IN ('travel', 'materials', 'subcontractor', 'equipment', 'other')
	),
	description TEXT NOT NULL,
	amount_cents INTEGER NOT NULL,
	billable INTEGER NOT NULL DEFAULT 1,
	status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'invoiced')),
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_expenses_contract ON expenses(contract_id);

CREATE TABLE IF NOT EXISTS invoices (
	id TEXT PRIMARY KEY,
	contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE RESTRICT,
	invoice_number TEXT NOT NULL,
	period_start TEXT NOT NULL,
	period_end TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid', 'overdue')),
	labor_total_cents INTEGER NOT NULL DEFAULT 0,
	expense_total_cents INTEGER NOT NULL DEFAULT 0,
	indirect_total_cents INTEGER NOT NULL DEFAULT 0,
	total_cents INTEGER NOT NULL DEFAULT 0,
	issued_date TEXT,
	due_date TEXT,
	paid_date TEXT,
	notes TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	UNIQUE (contract_id, invoice_number)
);
CREATE INDEX IF NOT EXISTS idx_invoices_contract ON invoices(contract_id);

-- Snapshot line items so a generated invoice stays fixed even if rates/timesheets change later.
CREATE TABLE IF NOT EXISTS invoice_line_items (
	id TEXT PRIMARY KEY,
	invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
	line_type TEXT NOT NULL CHECK (line_type IN ('labor', 'expense', 'indirect')),
	description TEXT NOT NULL,
	quantity REAL,
	rate_cents INTEGER,
	amount_cents INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_line_items_invoice ON invoice_line_items(invoice_id);

CREATE TABLE IF NOT EXISTS push_subscriptions (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	endpoint TEXT NOT NULL UNIQUE,
	p256dh TEXT NOT NULL,
	auth TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);
