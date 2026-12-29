import { assertDatabaseUrlIsSafe } from '../../apps/api/scripts/guard-database-url.mjs';

export const lockTimeout = '-c lock_timeout=5000';

export function migrationEnvironment(env) {
  const databaseUrl = env.DATABASE_URL;
  const jobDatabaseUrl = env.PGBOSS_DATABASE_URL ?? databaseUrl;
  for (const url of [databaseUrl, jobDatabaseUrl]) {
    if (!url || !URL.canParse(url) || !/^postgres(ql)?:\/\//.test(url)) {
      throw new Error('A PostgreSQL database URL is required');
    }
    assertDatabaseUrlIsSafe(url, env);
  }

  return {
    databaseUrl,
    jobEnvironment: {
      PATH: env.PATH,
      HOME: env.HOME,
      TZ: env.TZ,
      COREPACK_HOME: env.COREPACK_HOME,
      PNPM_HOME: env.PNPM_HOME,
      pnpm_config_verify_deps_before_run: env.pnpm_config_verify_deps_before_run,
      NODE_EXTRA_CA_CERTS: env.NODE_EXTRA_CA_CERTS,
      AIDO_ALLOW_REMOTE_DB: env.AIDO_ALLOW_REMOTE_DB,
      PGOPTIONS: env.PGOPTIONS ? `${env.PGOPTIONS} ${lockTimeout}` : lockTimeout,
      PGBOSS_DATABASE_URL: jobDatabaseUrl,
      PGBOSS_SCHEMA: env.JOB_SCHEMA ?? 'pgboss',
    },
  };
}
