/** 앱에서 테스트 코드만 담는 파일 */
export const TEST_SOURCES = ['**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}', '**/__tests__/**'];

/** 운영 코드에만 거는 앱 묶음이 excludeFiles로 뺀다. 테스트 도구(src/testing)도 테스트로 본다 */
export const TEST_FILES = [...TEST_SOURCES, 'src/testing/**'];

/** 테스트에만 거는 앱 묶음의 files. 도구 스크립트(scripts·plugins)의 테스트는 Jest가 아니라 뺀다 */
export const JEST_FILES = [
  'src/**/*.{spec,test}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}',
  'src/**/__tests__/**',
  'src/testing/**',
];

/** 서버 테스트. 서버는 .test.ts를 쓰지 않는다 */
export const SERVER_TEST_FILES = ['**/*.spec.ts', '**/*.integration-spec.ts'];

/** 원시 SQL을 쓸 수 있는 서버 파일. 까닭은 apps/api/docs/architecture/persistence.md의 raw SQL 표에 있다 */
export const RAW_SQL_FILES = [
  'apps/api/src/platform/database/cls-exclusive-runner.ts',
  'apps/api/src/platform/database/cls-unit-of-work.ts',
  'apps/api/src/platform/database/keyset.ts',
  'apps/api/src/platform/database/postgres-mutation-lock.adapter.ts',
  'apps/api/src/platform/database/schema/planning.schema.ts',
  'apps/api/src/platform/database/sequence.ts',
  'apps/api/src/platform/health/indicators/database.health.ts',
  'apps/api/src/platform/jobs/drizzle-pg-boss.database.ts',
  'apps/api/src/modules/identity/users/infrastructure/persistence/drizzle-growth-metrics.reader.ts',
  'apps/api/src/modules/notification/push-dispatches/infrastructure/persistence/drizzle-push-delivery-claim.repository.ts',
  'apps/api/src/modules/notification/push-dispatches/infrastructure/persistence/drizzle-push-delivery-finalization.repository.ts',
  'apps/api/src/modules/notification/push-dispatches/infrastructure/persistence/drizzle-push-delivery-history.repository.ts',
  'apps/api/src/modules/notification/push-dispatches/infrastructure/persistence/drizzle-push-delivery-lease.repository.ts',
  'apps/api/src/modules/notification/retention-assignments/infrastructure/persistence/drizzle-retention-assignment.repository.ts',
  'apps/api/src/modules/planning/todos/infrastructure/persistence/drizzle-todo-activation.reader.ts',
];
