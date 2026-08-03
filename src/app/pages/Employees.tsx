import { useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, EmptyState, Field, formatMoney, Input, Modal, Select } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { useAuth, useIsManager } from '../lib/auth-context';
import type { Employee } from '../lib/types';

type FormState = {
	name: string;
	email: string;
	title: string;
	laborCategory: string;
	payType: Employee['payType'];
	annualSalary: string;
	hourlyRate: string;
	standardHoursPerWeek: string;
	payPeriod: Employee['payPeriod'];
	status: Employee['status'];
	hireDate: string;
};

const emptyForm: FormState = {
	name: '',
	email: '',
	title: '',
	laborCategory: '',
	payType: 'salary',
	annualSalary: '',
	hourlyRate: '',
	standardHoursPerWeek: '40',
	payPeriod: 'weekly',
	status: 'active',
	hireDate: '',
};

type LoginFormState = { email: string; password: string; role: 'manager' | 'employee' };
const emptyLoginForm: LoginFormState = { email: '', password: '', role: 'employee' };

export function Employees() {
	const { user } = useAuth();
	const isAdmin = user?.role === 'admin';
	const isManager = useIsManager();

	const [employees, setEmployees] = useState<Employee[]>([]);
	const [loading, setLoading] = useState(true);
	const [editing, setEditing] = useState<Employee | null>(null);
	const [showModal, setShowModal] = useState(false);
	const [form, setForm] = useState<FormState>(emptyForm);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const [loginTarget, setLoginTarget] = useState<Employee | null>(null);
	const [loginForm, setLoginForm] = useState<LoginFormState>(emptyLoginForm);
	const [loginError, setLoginError] = useState<string | null>(null);
	const [loginSaving, setLoginSaving] = useState(false);

	function load() {
		setLoading(true);
		api
			.get<Employee[]>('/employees')
			.then(setEmployees)
			.finally(() => setLoading(false));
	}

	useEffect(load, []);

	function openCreate() {
		setEditing(null);
		setForm(emptyForm);
		setError(null);
		setShowModal(true);
	}

	function openEdit(employee: Employee) {
		setEditing(employee);
		setForm({
			name: employee.name,
			email: employee.email ?? '',
			title: employee.title ?? '',
			laborCategory: employee.laborCategory ?? '',
			payType: employee.payType,
			annualSalary: employee.annualSalary != null ? String(employee.annualSalary) : '',
			hourlyRate: employee.hourlyRate != null ? String(employee.hourlyRate) : '',
			standardHoursPerWeek: String(employee.standardHoursPerWeek),
			payPeriod: employee.payPeriod,
			status: employee.status,
			hireDate: employee.hireDate ?? '',
		});
		setError(null);
		setShowModal(true);
	}

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		setSaving(true);
		setError(null);
		const payload = {
			name: form.name,
			email: form.email || null,
			title: form.title || null,
			laborCategory: form.laborCategory || null,
			payType: form.payType,
			annualSalary: form.payType === 'salary' && form.annualSalary ? Number(form.annualSalary) : null,
			hourlyRate: form.payType === 'hourly' && form.hourlyRate ? Number(form.hourlyRate) : null,
			standardHoursPerWeek: Number(form.standardHoursPerWeek) || 40,
			payPeriod: form.payPeriod,
			status: form.status,
			hireDate: form.hireDate || null,
		};
		try {
			if (editing) {
				await api.patch(`/employees/${editing.id}`, payload);
			} else {
				await api.post('/employees', payload);
			}
			setShowModal(false);
			load();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : 'Failed to save employee');
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete(id: string) {
		if (!confirm('Delete this employee? This cannot be undone.')) return;
		try {
			await api.delete(`/employees/${id}`);
			load();
		} catch (err) {
			alert(err instanceof ApiError ? err.message : 'Failed to delete employee');
		}
	}

	function openLoginModal(employee: Employee) {
		setLoginTarget(employee);
		setLoginForm({ ...emptyLoginForm, email: employee.email ?? '' });
		setLoginError(null);
	}

	async function handleCreateLogin(e: FormEvent) {
		e.preventDefault();
		if (!loginTarget) return;
		setLoginSaving(true);
		setLoginError(null);
		try {
			await api.post(`/employees/${loginTarget.id}/create-login`, loginForm);
			setLoginTarget(null);
			load();
		} catch (err) {
			setLoginError(err instanceof ApiError ? err.message : 'Failed to create login');
		} finally {
			setLoginSaving(false);
		}
	}

	return (
		<div className="space-y-6">
			<div className="flex items-center justify-between">
				<h1 className="text-2xl font-bold text-gray-900">Employees</h1>
				{isManager && <Button onClick={openCreate}>New employee</Button>}
			</div>

			<Card className="p-0">
				{loading ? (
					<p className="p-5 text-sm text-gray-500">Loading…</p>
				) : employees.length === 0 ? (
					<EmptyState message="No employees yet." />
				) : (
					<table className="w-full text-sm">
						<thead>
							<tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
								<th className="px-5 py-3 font-medium">Name</th>
								<th className="px-5 py-3 font-medium">Title</th>
								<th className="px-5 py-3 font-medium">Labor category</th>
								<th className="px-5 py-3 font-medium">Pay</th>
								<th className="px-5 py-3 font-medium">Cadence</th>
								<th className="px-5 py-3 font-medium">Login</th>
								<th className="px-5 py-3 font-medium">Status</th>
								{isManager && <th className="px-5 py-3" />}
							</tr>
						</thead>
						<tbody>
							{employees.map((employee) => (
								<tr key={employee.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
									<td className="px-5 py-3">
										<p className="font-medium text-gray-900">{employee.name}</p>
										<p className="text-xs text-gray-500">{employee.email ?? '—'}</p>
									</td>
									<td className="px-5 py-3 text-gray-600">{employee.title ?? '—'}</td>
									<td className="px-5 py-3 text-gray-600">{employee.laborCategory ?? '—'}</td>
									<td className="px-5 py-3 text-gray-800">
										{employee.payType === 'salary'
											? employee.annualSalary != null
												? `${formatMoney(employee.annualSalary)}/yr`
												: '—'
											: employee.hourlyRate != null
												? `${formatMoney(employee.hourlyRate)}/hr`
												: '—'}
									</td>
									<td className="px-5 py-3 text-gray-600 capitalize">{employee.payPeriod}</td>
									<td className="px-5 py-3">
										{employee.userId ? (
											<span className="text-xs font-medium text-green-700">Active</span>
										) : isAdmin ? (
											<button onClick={() => openLoginModal(employee)} className="text-xs font-medium text-accent">
												Set up login
											</button>
										) : (
											<span className="text-xs text-gray-400">None</span>
										)}
									</td>
									<td className="px-5 py-3">
										<Badge status={employee.status} />
									</td>
									{isManager && (
										<td className="px-5 py-3 text-right">
											<button onClick={() => openEdit(employee)} className="mr-3 text-xs font-medium text-accent">
												Edit
											</button>
											<button onClick={() => handleDelete(employee.id)} className="text-xs font-medium text-red-600">
												Delete
											</button>
										</td>
									)}
								</tr>
							))}
						</tbody>
					</table>
				)}
			</Card>

			{showModal && (
				<Modal title={editing ? 'Edit employee' : 'New employee'} onClose={() => setShowModal(false)}>
					<form onSubmit={handleSubmit} className="space-y-4">
						<Field label="Name">
							<Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
						</Field>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Email">
								<Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
							</Field>
							<Field label="Title">
								<Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
							</Field>
						</div>
						<Field label="Labor category">
							<Input value={form.laborCategory} onChange={(e) => setForm({ ...form, laborCategory: e.target.value })} placeholder="e.g. Senior Software Engineer" />
						</Field>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Pay type">
								<Select value={form.payType} onChange={(e) => setForm({ ...form, payType: e.target.value as Employee['payType'] })}>
									<option value="salary">Salary</option>
									<option value="hourly">Hourly</option>
								</Select>
							</Field>
							{form.payType === 'salary' ? (
								<Field label="Annual salary ($)">
									<Input type="number" min="0" step="0.01" value={form.annualSalary} onChange={(e) => setForm({ ...form, annualSalary: e.target.value })} />
								</Field>
							) : (
								<Field label="Hourly rate ($)">
									<Input type="number" min="0" step="0.01" value={form.hourlyRate} onChange={(e) => setForm({ ...form, hourlyRate: e.target.value })} />
								</Field>
							)}
						</div>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Standard hours/week">
								<Input type="number" min="1" max="80" value={form.standardHoursPerWeek} onChange={(e) => setForm({ ...form, standardHoursPerWeek: e.target.value })} />
							</Field>
							<Field label="Timesheet cadence">
								<Select value={form.payPeriod} onChange={(e) => setForm({ ...form, payPeriod: e.target.value as Employee['payPeriod'] })}>
									<option value="weekly">Weekly</option>
									<option value="biweekly">Biweekly</option>
								</Select>
							</Field>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<Field label="Status">
								<Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Employee['status'] })}>
									<option value="active">Active</option>
									<option value="inactive">Inactive</option>
								</Select>
							</Field>
							<Field label="Hire date">
								<Input type="date" value={form.hireDate} onChange={(e) => setForm({ ...form, hireDate: e.target.value })} />
							</Field>
						</div>
						{error && <p className="text-sm text-red-600">{error}</p>}
						<div className="flex justify-end gap-2 pt-2">
							<Button type="button" variant="secondary" onClick={() => setShowModal(false)}>
								Cancel
							</Button>
							<Button type="submit" disabled={saving}>
								{saving ? 'Saving…' : 'Save'}
							</Button>
						</div>
					</form>
				</Modal>
			)}

			{loginTarget && (
				<Modal title={`Set up login for ${loginTarget.name}`} onClose={() => setLoginTarget(null)}>
					<form onSubmit={handleCreateLogin} className="space-y-4">
						<p className="text-xs text-gray-500">
							Creates an account they can sign in with directly. There's no email delivery yet, so share the password with them
							yourself.
						</p>
						<Field label="Email">
							<Input type="email" value={loginForm.email} onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })} required />
						</Field>
						<Field label="Temporary password">
							<Input
								type="text"
								minLength={8}
								value={loginForm.password}
								onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
								required
							/>
						</Field>
						<Field label="Role">
							<Select value={loginForm.role} onChange={(e) => setLoginForm({ ...loginForm, role: e.target.value as LoginFormState['role'] })}>
								<option value="employee">Employee — logs own hours only</option>
								<option value="manager">Manager — can also approve timesheets</option>
							</Select>
						</Field>
						{loginError && <p className="text-sm text-red-600">{loginError}</p>}
						<div className="flex justify-end gap-2 pt-2">
							<Button type="button" variant="secondary" onClick={() => setLoginTarget(null)}>
								Cancel
							</Button>
							<Button type="submit" disabled={loginSaving}>
								{loginSaving ? 'Creating…' : 'Create login'}
							</Button>
						</div>
					</form>
				</Modal>
			)}
		</div>
	);
}
