import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

import { lockTimeout, migrationEnvironment } from './environment.mjs';

const apiDirectory = resolve(import.meta.dirname, '../../apps/api');

const { databaseUrl, jobEnvironment } = migrationEnvironment(process.env);

execFileSync('pnpm', ['exec', 'pg-boss', 'migrate'], {
  stdio: 'inherit',
  env: jobEnvironment,
});

const pool = new pg.Pool({
  connectionString: databaseUrl,
  options: `-c TimeZone=UTC ${lockTimeout}`,
});

try {
  await migrate(drizzle({ client: pool }), {
    migrationsFolder: resolve(apiDirectory, 'drizzle'),
  });
  console.log('[migrate] migrations applied');
} finally {
  await pool.end();
}
