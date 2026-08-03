export type User = {
	id: string;
	email: string;
	name: string;
	role: 'admin' | 'manager' | 'employee';
	employeeId: string | null;
	reminderEnabled: boolean;
	reminderHourUtc: number | null;
};

export type Contract = {
	id: string;
	contractNumber: string | null;
	name: string;
	customer: string | null;
	contractType: 'ffp' | 't_and_m' | 'cpff' | 'cpif';
	status: 'active' | 'closed' | 'pending';
	totalValue: number;
	fundedValue: number;
	startDate: string | null;
	endDate: string | null;
	notes: string | null;
	createdAt: string;
	updatedAt: string;
};

export type Employee = {
	id: string;
	userId: string | null;
	name: string;
	email: string | null;
	title: string | null;
	laborCategory: string | null;
	payType: 'salary' | 'hourly';
	annualSalary: number | null;
	hourlyRate: number | null;
	standardHoursPerWeek: number;
	payPeriod: 'weekly' | 'biweekly';
	status: 'active' | 'inactive';
	hireDate: string | null;
	createdAt: string;
};

export const INDIRECT_CATEGORIES = ['overhead', 'g_and_a', 'pto', 'holiday', 'sick', 'business_development'] as const;
export type IndirectCategory = (typeof INDIRECT_CATEGORIES)[number];

export type TimesheetEntry = {
	id: string;
	timesheetId: string;
	entryDate: string;
	contractId: string | null;
	indirectCategory: IndirectCategory | null;
	hours: number;
	notes: string | null;
};

export type Timesheet = {
	id: string;
	employeeId: string;
	periodStartDate: string;
	periodDays: 7 | 14;
	status: 'draft' | 'submitted' | 'approved' | 'rejected';
	submittedAt: string | null;
	approvedAt: string | null;
	approvedBy: string | null;
	createdAt: string;
	entries?: TimesheetEntry[];
};

export type TeamStatusRow = {
	employeeId: string;
	employeeName: string;
	payPeriod: 'weekly' | 'biweekly';
	timesheetId: string | null;
	periodStartDate: string | null;
	periodDays: number | null;
	status: 'draft' | 'submitted' | 'approved' | 'rejected' | null;
	totalHours: number;
};

export type Expense = {
	id: string;
	contractId: string;
	employeeId: string | null;
	expenseDate: string;
	category: 'travel' | 'materials' | 'subcontractor' | 'equipment' | 'other';
	description: string;
	amount: number;
	billable: boolean;
	status: 'pending' | 'approved' | 'rejected' | 'invoiced';
	createdAt: string;
};

export type RatePool = {
	id: string;
	name: string;
	rateType: 'fringe' | 'overhead' | 'g_and_a' | 'material_handling';
	rate: number;
	fiscalYear: number;
	effectiveDate: string;
	createdAt: string;
};

export type InvoiceLineItem = {
	id: string;
	invoiceId: string;
	lineType: 'labor' | 'expense' | 'indirect';
	description: string;
	quantity: number | null;
	rate: number | null;
	amount: number;
};

export type Invoice = {
	id: string;
	contractId: string;
	invoiceNumber: string;
	periodStart: string;
	periodEnd: string;
	status: 'draft' | 'sent' | 'paid' | 'overdue';
	laborTotal: number;
	expenseTotal: number;
	indirectTotal: number;
	total: number;
	issuedDate: string | null;
	dueDate: string | null;
	paidDate: string | null;
	notes: string | null;
	createdAt: string;
	lineItems?: InvoiceLineItem[];
};

export type DashboardSummary = {
	activeContracts: number;
	totalContractValue: number;
	totalFundedValue: number;
	unbilledLaborValue: number;
	hoursThisWeek: number;
	pendingApprovals: number;
	pendingExpenses: number;
	outstandingInvoiceValue: number;
	outstandingInvoiceCount: number;
	upcomingEndDates: Array<{ id: string; name: string; contractNumber: string | null; endDate: string }>;
};
