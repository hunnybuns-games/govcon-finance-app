#!/usr/bin/env node
// Bootstraps the first login for a fresh database. There's no sign-up flow by design (only an
// admin can provision logins from the UI) -- so the very first admin has to be inserted directly.
//
// Usage:
//   node scripts/create-admin.mjs --email you@example.com --name "Your Name" --password 'temp pw' [--remote]
// or omit --password to be prompted for it.

import { randomBytes, pbkdf2Sync, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';

function parseArgs(argv) {
	const args = { remote: false, role: 'admin' };
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === '--remote') args.remote = true;
		else if (arg === '--email') args.email = argv[++i];
		else if (arg === '--name') args.name = argv[++i];
		else if (arg === '--password') args.password = argv[++i];
		else if (arg === '--role') args.role = argv[++i];
	}
	return args;
}

function prompt(question) {
	const rl = createInterface({ input: process.stdin, output: process.stdout });
	return new Promise((resolve) => rl.question(question, (answer) => {
		rl.close();
		resolve(answer);
	}));
}

function hashPassword(password) {
	const salt = randomBytes(16);
	const hash = pbkdf2Sync(password, salt, 100_000, 32, 'sha256');
	return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

function sqlEscape(value) {
	return value.replace(/'/g, "''");
}

async function main() {
	const args = parseArgs(process.argv.slice(2));

	if (!args.email) args.email = await prompt('Email: ');
	if (!args.name) args.name = await prompt('Name: ');
	if (!args.password) args.password = await prompt('Password (min 8 chars): ');
	if (!['admin', 'manager'].includes(args.role)) {
		console.error(`Invalid --role "${args.role}" -- must be admin or manager (employees are created via the UI).`);
		process.exit(1);
	}
	if (args.password.length < 8) {
		console.error('Password must be at least 8 characters.');
		process.exit(1);
	}

	const id = randomUUID();
	const passwordHash = hashPassword(args.password);
	const sql = `INSERT INTO users (id, email, password_hash, name, role) VALUES ('${id}', '${sqlEscape(args.email.toLowerCase())}', '${passwordHash}', '${sqlEscape(args.name)}', '${args.role}');`;

	const dir = mkdtempSync(join(tmpdir(), 'govcon-admin-'));
	const file = join(dir, 'create-admin.sql');
	writeFileSync(file, sql);

	const flag = args.remote ? '--remote' : '--local';
	console.log(`\nRunning against ${args.remote ? 'REMOTE (real Cloudflare)' : 'local'} D1...\n`);
	// shell: true is required on Windows -- without it, spawning "npx" (really npx.cmd) fails to
	// resolve and spawnSync just sets result.error instead of throwing, which we used to ignore.
	const result = spawnSync('npx', ['wrangler', 'd1', 'execute', 'govcon-finance-db', flag, '--file', file], {
		stdio: 'inherit',
		shell: true,
	});
	rmSync(dir, { recursive: true, force: true });

	if (result.error) {
		console.error('\nFailed to run wrangler:', result.error.message);
		process.exit(1);
	}
	if (result.status !== 0) process.exit(result.status ?? 1);
	console.log(`\nDone. Log in with ${args.email} / the password you entered.`);
}

main();
