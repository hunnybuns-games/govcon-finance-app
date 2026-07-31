import type { ButtonHTMLAttributes, InputHTMLAttributes, LabelHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
	return <div className={`rounded-lg border border-gray-200 bg-white p-5 shadow-sm ${className}`}>{children}</div>;
}

export function Button({
	variant = 'primary',
	className = '',
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' }) {
	const base = 'inline-flex items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
	const variants: Record<string, string> = {
		primary: 'bg-accent text-white hover:bg-accent-dark',
		secondary: 'bg-gray-100 text-gray-800 hover:bg-gray-200',
		danger: 'bg-red-50 text-red-700 hover:bg-red-100',
		ghost: 'text-gray-600 hover:bg-gray-100',
	};
	return <button className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
	return (
		<input
			{...props}
			className={`w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent ${props.className ?? ''}`}
		/>
	);
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
	return (
		<select
			{...props}
			className={`w-full rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent ${props.className ?? ''}`}
		/>
	);
}

export function Label(props: LabelHTMLAttributes<HTMLLabelElement>) {
	return <label {...props} className={`mb-1 block text-xs font-medium text-gray-600 ${props.className ?? ''}`} />;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div>
			<Label>{label}</Label>
			{children}
		</div>
	);
}

const badgeColors: Record<string, string> = {
	active: 'bg-green-100 text-green-800',
	approved: 'bg-green-100 text-green-800',
	paid: 'bg-green-100 text-green-800',
	closed: 'bg-gray-100 text-gray-700',
	pending: 'bg-amber-100 text-amber-800',
	submitted: 'bg-amber-100 text-amber-800',
	sent: 'bg-blue-100 text-blue-800',
	overdue: 'bg-red-100 text-red-800',
	draft: 'bg-gray-100 text-gray-700',
	rejected: 'bg-red-100 text-red-800',
	inactive: 'bg-gray-100 text-gray-700',
	invoiced: 'bg-blue-100 text-blue-800',
};

export function Badge({ status }: { status: string }) {
	const colorClass = badgeColors[status] ?? 'bg-gray-100 text-gray-700';
	return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium capitalize ${colorClass}`}>{status.replace(/_/g, ' ')}</span>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
			<div
				className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl"
				onClick={(e) => e.stopPropagation()}
			>
				<div className="mb-4 flex items-center justify-between">
					<h2 className="text-lg font-semibold text-gray-900">{title}</h2>
					<button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Close">
						✕
					</button>
				</div>
				{children}
			</div>
		</div>
	);
}

export function formatMoney(value: number): string {
	return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function EmptyState({ message }: { message: string }) {
	return <p className="py-8 text-center text-sm text-gray-500">{message}</p>;
}
