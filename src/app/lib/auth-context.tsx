import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from './api';
import type { User } from './types';

type AuthState = {
	user: User | null;
	loading: boolean;
	login: (email: string, password: string) => Promise<void>;
	logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
	const [user, setUser] = useState<User | null>(null);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		api
			.get<User>('/auth/me')
			.then(setUser)
			.catch(() => setUser(null))
			.finally(() => setLoading(false));
	}, []);

	const login = useCallback(async (email: string, password: string) => {
		const loggedInUser = await api.post<User>('/auth/login', { email, password });
		setUser(loggedInUser);
	}, []);

	const logout = useCallback(async () => {
		await api.post('/auth/logout').catch(() => undefined);
		setUser(null);
	}, []);

	return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
	const ctx = useContext(AuthContext);
	if (!ctx) throw new Error('useAuth must be used within AuthProvider');
	return ctx;
}

/** Matches the server-side MANAGER_ROLES check -- keep in sync with src/worker/lib/authz.ts. */
export function useIsManager(): boolean {
	const { user } = useAuth();
	return user?.role === 'admin' || user?.role === 'manager';
}

export { ApiError };
