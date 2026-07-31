import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Button, Card, Field, Input } from '../components/ui';
import { ApiError, useAuth } from '../lib/auth-context';

export function Login() {
	const { user, login } = useAuth();
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	if (user) return <Navigate to="/" replace />;

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		setError(null);
		setSubmitting(true);
		try {
			await login(email, password);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : 'Something went wrong');
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
			<Card className="w-full max-w-sm">
				<h1 className="mb-1 text-xl font-bold text-gray-900">GovCon Finance</h1>
				<p className="mb-6 text-sm text-gray-500">Sign in to your account</p>
				<form onSubmit={handleSubmit} className="space-y-4">
					<Field label="Email">
						<Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
					</Field>
					<Field label="Password">
						<Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
					</Field>
					{error && <p className="text-sm text-red-600">{error}</p>}
					<Button type="submit" className="w-full" disabled={submitting}>
						{submitting ? 'Signing in…' : 'Sign in'}
					</Button>
				</form>
			</Card>
		</div>
	);
}
