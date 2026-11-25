// Starts the built core for browser e2e on a fresh, migrated database.
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const admin = process.env.TEST_DATABASE_URL ?? 'postgresql://friday:friday@localhost:54329/friday';
const client = new pg.Client({ connectionString: admin });
await client.connect();
await client.query('DROP DATABASE IF EXISTS friday_web_e2e WITH (FORCE)');
await client.query('CREATE DATABASE friday_web_e2e');
await client.end();

const url = new URL(admin);
url.pathname = '/friday_web_e2e';
const core = new URL('../../core/', import.meta.url).pathname;
execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
  cwd: core,
  env: { ...process.env, DATABASE_URL: url.toString() },
  stdio: 'pipe',
});
process.env.DATABASE_URL = url.toString();
await import(`${core}dist/main.js`);
