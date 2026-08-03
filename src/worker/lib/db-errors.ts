export function isForeignKeyConstraintError(err: unknown): boolean {
	const message = err instanceof Error ? err.message : String(err);
	return /FOREIGN KEY constraint failed|SQLITE_CONSTRAINT/i.test(message);
}
