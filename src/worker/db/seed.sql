-- Demo data for local development.
-- Logins (both ChangeMe123! -- change immediately in any real deployment):
--   admin@govconbuilders.com   / admin role
--   keenan@govconbuilders.com  / employee role

INSERT INTO users (id, email, password_hash, name, role) VALUES
	('11111111-1111-1111-1111-111111111111', 'admin@govconbuilders.com', 'd1eb8b083e97c16862ef17d5fdf196a6:7c7cf58af5b8a44cb98cde9c7dc21713f51b0a37b40f6cc3bbb9c68338befc36', 'Admin', 'admin'),
	('11111111-1111-1111-1111-111111111112', 'keenan@govconbuilders.com', '28ab4a88f5f2d92d474f761f7e68e9af:9038a70d5d56804f24fc22a5472a46b6744c1a4a951a20a619f1b683cd3f238b', 'Keenan Tisdell', 'employee');

INSERT INTO employees (id, user_id, name, email, title, labor_category, pay_type, annual_salary_cents, standard_hours_per_week, pay_period, hire_date) VALUES
	('22222222-2222-2222-2222-222222222221', '11111111-1111-1111-1111-111111111111', 'Hunter Hays', 'admin@govconbuilders.com', 'Co-Founder / Cloud Infrastructure', 'Senior DevOps Engineer', 'salary', 14000000, 40, 'weekly', '2026-01-15'),
	('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111112', 'Keenan Tisdell', 'keenan@govconbuilders.com', 'Co-Founder / Backend Engineer', 'Senior Software Engineer', 'salary', 14000000, 40, 'biweekly', '2026-01-15');

INSERT INTO contracts (id, contract_number, name, customer, contract_type, status, total_value_cents, funded_value_cents, start_date, end_date, notes) VALUES
	('33333333-3333-3333-3333-333333333331', 'W91CRB-26-C-0042', 'Cloud Migration Support', 'Dept. of Example Agency (prime)', 't_and_m', 'active', 25000000, 12500000, '2026-03-01', '2027-02-28', 'Subcontract under prime; T&M cloud migration support.'),
	('33333333-3333-3333-3333-333333333332', 'INTERNAL-BD', 'Business Development', 'Internal', 'ffp', 'active', 0, 0, '2026-01-01', NULL, 'Non-billable internal bucket for proposal writing, capture, etc.');

INSERT INTO indirect_rate_pools (id, name, rate_type, rate, fiscal_year, effective_date) VALUES
	('44444444-4444-4444-4444-444444444441', 'Fringe', 'fringe', 0.32, 2026, '2026-01-01'),
	('44444444-4444-4444-4444-444444444442', 'Overhead', 'overhead', 0.45, 2026, '2026-01-01'),
	('44444444-4444-4444-4444-444444444443', 'G&A', 'g_and_a', 0.15, 2026, '2026-01-01');

INSERT INTO timesheets (id, employee_id, period_start_date, period_days, status, submitted_at, approved_at, approved_by) VALUES
	('55555555-5555-5555-5555-555555555551', '22222222-2222-2222-2222-222222222221', '2026-07-20', 7, 'approved', '2026-07-24 17:00:00', '2026-07-25 09:00:00', '11111111-1111-1111-1111-111111111111');

INSERT INTO timesheet_entries (id, timesheet_id, entry_date, contract_id, indirect_category, hours, notes) VALUES
	('66666666-6666-6666-6666-666666666661', '55555555-5555-5555-5555-555555555551', '2026-07-20', '33333333-3333-3333-3333-333333333331', NULL, 8, 'Migration runbook'),
	('66666666-6666-6666-6666-666666666662', '55555555-5555-5555-5555-555555555551', '2026-07-21', '33333333-3333-3333-3333-333333333331', NULL, 8, 'IAM policy review'),
	('66666666-6666-6666-6666-666666666663', '55555555-5555-5555-5555-555555555551', '2026-07-22', '33333333-3333-3333-3333-333333333331', NULL, 6, 'Migration runbook'),
	('66666666-6666-6666-6666-666666666664', '55555555-5555-5555-5555-555555555551', '2026-07-22', NULL, 'business_development', 2, 'Capability statement draft'),
	('66666666-6666-6666-6666-666666666665', '55555555-5555-5555-5555-555555555551', '2026-07-23', '33333333-3333-3333-3333-333333333331', NULL, 8, 'Cutover rehearsal'),
	('66666666-6666-6666-6666-666666666666', '55555555-5555-5555-5555-555555555551', '2026-07-24', NULL, 'pto', 8, NULL);

INSERT INTO expenses (id, contract_id, employee_id, expense_date, category, description, amount_cents, billable, status) VALUES
	('77777777-7777-7777-7777-777777777771', '33333333-3333-3333-3333-333333333331', '22222222-2222-2222-2222-222222222221', '2026-07-18', 'travel', 'Kickoff meeting flight (DCA)', 42500, 1, 'approved');
