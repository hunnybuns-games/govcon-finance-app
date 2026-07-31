import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth-context';

const managerNavItems = [
	{ to: '/', label: 'Dashboard', end: true },
	{ to: '/contracts', label: 'Contracts' },
	{ to: '/employees', label: 'Employees' },
	{ to: '/timesheets', label: 'Timesheets' },
	{ to: '/expenses', label: 'Expenses' },
	{ to: '/invoices', label: 'Invoices' },
	{ to: '/settings', label: 'Settings' },
];

const employeeNavItems = [
	{ to: '/timesheets', label: 'Timesheets', end: true },
	{ to: '/settings', label: 'Settings' },
];

export function Layout() {
	const { user, logout } = useAuth();
	const navItems = user?.role === 'employee' ? employeeNavItems : managerNavItems;

	return (
		<div className="flex min-h-screen bg-gray-50">
			<aside className="flex w-56 flex-col border-r border-gray-200 bg-white">
				<div className="px-5 py-5">
					<span className="text-lg font-bold text-accent">GovCon Finance</span>
				</div>
				<nav className="flex-1 space-y-0.5 px-2">
					{navItems.map((item) => (
						<NavLink
							key={item.to}
							to={item.to}
							end={item.end}
							className={({ isActive }) =>
								`block rounded-md px-3 py-2 text-sm font-medium ${
									isActive ? 'bg-accent/10 text-accent' : 'text-gray-600 hover:bg-gray-100'
								}`
							}
						>
							{item.label}
						</NavLink>
					))}
				</nav>
				<div className="border-t border-gray-200 px-4 py-4">
					<p className="truncate text-sm font-medium text-gray-800">{user?.name}</p>
					<p className="truncate text-xs text-gray-500">{user?.email}</p>
					<button onClick={() => logout()} className="mt-2 text-xs font-medium text-gray-500 hover:text-accent">
						Sign out
					</button>
				</div>
			</aside>
			<main className="flex-1 overflow-y-auto p-8">
				<Outlet />
			</main>
		</div>
	);
}
