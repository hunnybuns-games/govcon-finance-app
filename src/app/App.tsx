import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './lib/auth-context';
import { Contracts } from './pages/Contracts';
import { Dashboard } from './pages/Dashboard';
import { Employees } from './pages/Employees';
import { Expenses } from './pages/Expenses';
import { Invoices } from './pages/Invoices';
import { Login } from './pages/Login';
import { Settings } from './pages/Settings';
import { Timesheets } from './pages/Timesheets';

function RequireAuth({ children }: { children: React.ReactNode }) {
	const { user, loading } = useAuth();
	if (loading) return <div className="flex min-h-screen items-center justify-center text-sm text-gray-500">Loading…</div>;
	if (!user) return <Navigate to="/login" replace />;
	return <>{children}</>;
}

function Home() {
	const { user } = useAuth();
	if (user?.role === 'employee') return <Navigate to="/timesheets" replace />;
	return <Dashboard />;
}

function AppRoutes() {
	return (
		<Routes>
			<Route path="/login" element={<Login />} />
			<Route
				path="/"
				element={
					<RequireAuth>
						<Layout />
					</RequireAuth>
				}
			>
				<Route index element={<Home />} />
				<Route path="contracts" element={<Contracts />} />
				<Route path="employees" element={<Employees />} />
				<Route path="timesheets" element={<Timesheets />} />
				<Route path="expenses" element={<Expenses />} />
				<Route path="invoices" element={<Invoices />} />
				<Route path="settings" element={<Settings />} />
			</Route>
			<Route path="*" element={<Navigate to="/" replace />} />
		</Routes>
	);
}

export function App() {
	return (
		<AuthProvider>
			<AppRoutes />
		</AuthProvider>
	);
}
