import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { migrationEnvironment } from '../../tooling/database-migrate/environment.mjs';

const app = 'postgresql://app@db/main?sslmode=verify-full';
const owner = 'postgresql://owner@db/main?sslmode=verify-full';
const queue = 'postgresql://jobs@db/queue?sslmode=verify-full';

function composeConfig(t, { apiSettings = '', ownerSettings = `DATABASE_URL=${owner}` } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'aido-compose-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'apps/api'), { recursive: true });
  copyFileSync(
    new URL('../../docker-compose.prod.yml', import.meta.url),
    join(root, 'docker-compose.prod.yml'),
  );
  writeFileSync(
    join(root, 'apps/api/.env'),
    [
      `DATABASE_URL=${app}`,
      'JWT_SECRET=fixture',
      'EXPO_ACCESS_TOKEN=fixture',
      'REVENUECAT_API_V2_SECRET_KEY=fixture',
      apiSettings,
    ].join('\n'),
  );
  writeFileSync(join(root, 'apps/api/.env.migrate'), ownerSettings);
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    API_DIGEST: 'sha256:' + '1'.repeat(64),
    MIGRATE_DIGEST: 'sha256:' + '2'.repeat(64),
    AIDO_WORKER_CONTRACT: '1',
  };
  const config = (files, service) =>
    spawnSync(
      'docker',
      [
        'compose',
        ...files.flatMap((file) => ['--env-file', `apps/api/${file}`]),
        '-f',
        'docker-compose.prod.yml',
        'config',
        '--format',
        'json',
        service,
      ],
      { cwd: root, env, encoding: 'utf8' },
    );
  const service = (files, name) => {
    const result = config(files, name);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).services[name];
  };
  return { config, service, env };
}

test('운영 Compose는 API와 migration의 역할을 분리하고 큐 주소가 없으면 소유자 주소를 쓴다', (t) => {
  // Given
  const { service, env } = composeConfig(t);

  // When
  const api = service(['.env'], 'api-blue');
  const migration = service(['.env', '.env.migrate'], 'migrate');

  // Then
  assert.equal(api.image, `ghcr.io/aiddoo/aido-platform-api@${env.API_DIGEST}`);
  assert.equal(api.environment.DATABASE_URL, app);
  assert.equal(api.environment.JWT_SECRET, 'fixture');
  assert.equal(migration.image, `ghcr.io/aiddoo/aido-platform-migrate@${env.MIGRATE_DIGEST}`);
  assert.deepEqual(migration.environment, {
    DATABASE_URL: owner,
    PGBOSS_DATABASE_URL: owner,
    JOB_SCHEMA: 'pgboss',
    PGOPTIONS: '',
    NODE_EXTRA_CA_CERTS: '/app/certs/rds-ca.pem',
    AIDO_ALLOW_REMOTE_DB: '1',
  });
});

test('기존 큐 DB와 스키마, PG 옵션과 CA를 보존하고 전용 파일의 설정을 우선한다', (t) => {
  // Given
  const { service } = composeConfig(t, {
    apiSettings: [
      `PGBOSS_DATABASE_URL=${queue}`,
      'JOB_SCHEMA=jobs',
      'PGOPTIONS=-c statement_timeout=30000',
      'NODE_EXTRA_CA_CERTS=/app/certs/custom.pem',
    ].join('\n'),
    ownerSettings: `DATABASE_URL=${owner}\nJOB_SCHEMA=owner_jobs\nJWT_SECRET=unrelated`,
  });

  // When
  const migration = service(['.env', '.env.migrate'], 'migrate');

  // Then
  assert.deepEqual(migration.environment, {
    DATABASE_URL: owner,
    PGBOSS_DATABASE_URL: queue,
    JOB_SCHEMA: 'owner_jobs',
    PGOPTIONS: '-c statement_timeout=30000',
    NODE_EXTRA_CA_CERTS: '/app/certs/custom.pem',
    AIDO_ALLOW_REMOTE_DB: '1',
  });
});

test('전용 파일에 소유자 주소가 없으면 API 파일과 합치기 전 검증에 실패한다', (t) => {
  // Given
  const { config } = composeConfig(t, { ownerSettings: 'JOB_SCHEMA=jobs' });

  // When
  const result = config(['.env.migrate'], 'migrate');

  // Then
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /DATABASE_URL/);
  assert.doesNotMatch(result.stdout + result.stderr, /postgresql:|JWT_SECRET/);
});

test('큐 migration 자식은 별도 DB 주소와 실행에 필요한 설정만 받으며 잠금은 5초로 제한한다', () => {
  // Given
  const runtime = {
    PATH: '/usr/bin',
    HOME: '/app',
    TZ: 'UTC',
    COREPACK_HOME: '/usr/local/share/corepack',
    PNPM_HOME: '/app/pnpm',
    pnpm_config_verify_deps_before_run: 'false',
    NODE_EXTRA_CA_CERTS: '/app/certs/rds-ca.pem',
    AIDO_ALLOW_REMOTE_DB: '1',
  };

  // When
  const migration = migrationEnvironment({
    ...runtime,
    DATABASE_URL: owner,
    PGBOSS_DATABASE_URL: queue,
    JOB_SCHEMA: 'jobs',
    PGOPTIONS: '-c statement_timeout=30000',
    JWT_SECRET: 'fixture',
    EXPO_ACCESS_TOKEN: 'fixture',
    REVENUECAT_API_V2_SECRET_KEY: 'fixture',
    NODE_OPTIONS: '--inspect',
    npm_config_auth: 'fixture',
  });

  // Then
  assert.equal(migration.databaseUrl, owner);
  assert.deepEqual(migration.jobEnvironment, {
    ...runtime,
    PGBOSS_DATABASE_URL: queue,
    PGBOSS_SCHEMA: 'jobs',
    PGOPTIONS: '-c statement_timeout=30000 -c lock_timeout=5000',
  });
});

test('큐 주소와 스키마를 지정하지 않으면 주 DB와 pgboss 스키마로 실행한다', () => {
  // When
  const { jobEnvironment } = migrationEnvironment({ DATABASE_URL: owner });

  // Then
  assert.equal(jobEnvironment.PGBOSS_DATABASE_URL, owner);
  assert.equal(jobEnvironment.PGBOSS_SCHEMA, 'pgboss');
  assert.equal(jobEnvironment.PGOPTIONS, '-c lock_timeout=5000');
});

test('두 주소 중 하나라도 누락·오류·허용하지 않은 원격 주소면 migration을 준비하지 않는다', () => {
  // Given
  const remote = 'postgresql://fixture@db.example/main';

  // When
  const invalid = [
    {},
    { DATABASE_URL: owner, PGBOSS_DATABASE_URL: remote },
    { DATABASE_URL: remote, PGBOSS_DATABASE_URL: queue },
    { DATABASE_URL: owner, PGBOSS_DATABASE_URL: 'invalid', AIDO_ALLOW_REMOTE_DB: '1' },
  ];

  // Then
  for (const env of invalid) {
    assert.throws(() => migrationEnvironment(env));
  }
});
