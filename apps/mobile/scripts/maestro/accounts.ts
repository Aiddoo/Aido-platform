import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

import { Client } from 'pg';
import { z } from 'zod';

import { loadWorkspaceEnv, ENV_FILE } from './workspace.ts';

const LOCAL_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  'db',
  'api',
  'host.docker.internal',
]);
const DEFAULT_API_URL = 'http://localhost:8080';
const DEFAULT_DATABASE_URL = 'postgresql://postgres:postgres@localhost:5433/aido';
const EMAIL_DOMAIN = 'example.test';

const ACCOUNT_ROLES = ['main', 'second'] as const;
type AccountRole = (typeof ACCOUNT_ROLES)[number];

const ENV_KEYS = {
  main: {
    email: 'MAESTRO_MAIN_EMAIL',
    password: 'MAESTRO_MAIN_PASSWORD',
    name: 'MAESTRO_MAIN_NAME',
  },
  second: {
    email: 'MAESTRO_SECOND_EMAIL',
    password: 'MAESTRO_SECOND_PASSWORD',
    name: 'MAESTRO_SECOND_NAME',
  },
} as const satisfies Record<AccountRole, Record<'email' | 'password' | 'name', string>>;

const ACCOUNT_NAMES = { main: 'Maestro Main', second: 'Maestro Second' } as const satisfies Record<
  AccountRole,
  string
>;

interface Target {
  apiUrl: string;
  databaseUrl: string;
  label: string;
}

function fail(message: string): never {
  throw new Error('[e2e:accounts] ' + message);
}

function resolveTarget(): Target {
  if (process.env.NODE_ENV === 'production') {
    fail('NODE_ENV=production에서는 실행하지 않습니다.');
  }

  const apiUrl = process.env.MAESTRO_API_URL ?? DEFAULT_API_URL;
  const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;

  let api: URL;
  let db: URL;
  try {
    api = new URL(apiUrl);
    db = new URL(databaseUrl);
  } catch {
    return fail('MAESTRO_API_URL 또는 DATABASE_URL을 해석할 수 없습니다.');
  }

  if (api.protocol !== 'http:' || !LOCAL_HOSTS.has(api.hostname.toLowerCase())) {
    fail(`로컬 HTTP API만 허용합니다. 현재 host: ${api.hostname}`);
  }
  if (
    !['postgres:', 'postgresql:'].includes(db.protocol) ||
    !LOCAL_HOSTS.has(db.hostname.toLowerCase())
  ) {
    fail(`로컬 PostgreSQL만 허용합니다. 현재 host: ${db.hostname}`);
  }
  if (db.search || db.hash) {
    fail('DB 주소의 호스트·데이터베이스를 덮어쓸 수 있는 추가 옵션은 허용하지 않습니다.');
  }
  const dbName = decodeURIComponent(db.pathname.slice(1));
  if (!/^[a-zA-Z0-9_-]+$/.test(dbName) || /prod/i.test(dbName)) {
    fail('DATABASE_URL의 database 이름이 비었거나 prod를 포함합니다.');
  }

  // 비밀번호·사용자 이름은 출력하지 않는다
  return { apiUrl: api.origin, databaseUrl, label: `api=${api.host} db=${db.host}/${dbName}` };
}

async function connectDatabase(databaseUrl: string): Promise<Client> {
  const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
  await client.connect();
  return client;
}

function readEnvFile(): Map<string, string> {
  if (!existsSync(ENV_FILE)) {
    return new Map();
  }
  const entries = z.record(z.string(), z.string()).parse(parseEnv(readFileSync(ENV_FILE, 'utf8')));
  return new Map(Object.entries(entries));
}

function writeEnvFile(entries: Map<string, string>): void {
  // shell에서 읽는 파일이라 공백 등이 있는 값은 따옴표로 감싼다
  const quote = (value: string) => (/^[A-Za-z0-9_.@+:/-]*$/.test(value) ? value : `"${value}"`);
  const body = [...entries].map(([key, value]) => `${key}=${quote(value)}`).join('\n');
  writeFileSync(ENV_FILE, `${body}\n`, { mode: 0o600 });
  chmodSync(ENV_FILE, 0o600);
}

export function requireTestEmail(role: AccountRole, email: string | undefined): string {
  if (
    email == null ||
    !/^maestro-(main|second)\+\d+@example\.test$/.test(email) ||
    !email.startsWith('maestro-' + role + '+')
  ) {
    fail('create로 만든 ' + role + ' 계정만 초기화하거나 삭제할 수 있습니다.');
  }
  return email;
}

async function registerAccount(
  apiUrl: string,
  input: { email: string; password: string; name: string },
): Promise<void> {
  const response = await fetch(`${apiUrl}/v1/auth/register`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      email: input.email,
      password: input.password,
      passwordConfirm: input.password,
      name: input.name,
      termsAgreed: true,
      privacyAgreed: true,
    }),
  });
  if (!response.ok) {
    fail(
      `가입 API가 ${response.status}로 응답했습니다. 서버가 켜져 있는지, 분당 가입 제한에 걸리지 않았는지 확인하세요.`,
    );
  }
}

function randomPassword(): string {
  // 영문+숫자 필수 규칙을 늘 만족한다
  return `Mx${randomBytes(9)
    .toString('base64url')
    .replaceAll(/[^A-Za-z0-9]/g, 'a')}9`;
}

async function createAccounts(target: Target): Promise<void> {
  const stamp = Date.now();
  const entries = readEnvFile();
  if (ACCOUNT_ROLES.some((role) => entries.get(ENV_KEYS[role].email))) {
    fail('기존 계정을 덮어쓸 수 없습니다. 먼저 e2e:accounts delete로 정리하세요.');
  }
  const db = await connectDatabase(target.databaseUrl);
  try {
    for (const role of ACCOUNT_ROLES) {
      const account = {
        email: `maestro-${role}+${stamp}@${EMAIL_DOMAIN}`,
        password: randomPassword(),
        name: ACCOUNT_NAMES[role],
      };
      await registerAccount(target.apiUrl, account);
      entries.set(ENV_KEYS[role].email, account.email);
      entries.set(ENV_KEYS[role].password, account.password);
      entries.set(ENV_KEYS[role].name, account.name);
      // 다음 가입이나 인증이 실패해도 이미 만든 계정은 삭제할 수 있어야 한다
      writeEnvFile(entries);
      // 메일 인증 코드 대신 로컬 DB에서 인증 완료로 표시한다
      const verification = await db.query(
        `UPDATE "User" SET "emailVerifiedAt" = now(), "status" = 'ACTIVE', "updatedAt" = now() WHERE "email" = $1`,
        [account.email],
      );
      if (verification.rowCount !== 1) {
        fail('가입한 사용자가 로컬 DB에 없습니다. API와 DB가 같은 환경인지 확인하세요.');
      }
    }
  } finally {
    await db.end();
  }
  process.stdout.write(
    `main·second 계정을 만들고 ${ENV_FILE}에 기록했습니다(비밀번호는 출력하지 않습니다).\n`,
  );
}

type Fixture = 'invitation' | 'friend-request' | 'all';

async function withTransaction(
  target: Target,
  run: (database: Client) => Promise<void>,
): Promise<void> {
  const database = await connectDatabase(target.databaseUrl);
  try {
    await database.query('BEGIN');
    await database.query("SET LOCAL lock_timeout = '3s'");
    await run(database);
    await database.query('COMMIT');
  } catch (error) {
    await database.query('ROLLBACK');
    throw error;
  } finally {
    await database.end();
  }
}

export async function resetFixture(fixture: Fixture): Promise<void> {
  const target = resolveTarget();
  const mainEmail = requireTestEmail('main', process.env.MAESTRO_MAIN_EMAIL);
  const secondEmail = requireTestEmail('second', process.env.MAESTRO_SECOND_EMAIL);
  await withTransaction(target, async (database) => {
    const { rows } = await database.query<{ id: string; email: string }>(
      'SELECT "id", "email" FROM "User" WHERE "email" IN ($1, $2) ORDER BY "id" FOR UPDATE',
      [mainEmail, secondEmail],
    );
    const main = rows.find((user) => user.email === mainEmail)?.id;
    const second = rows.find((user) => user.email === secondEmail)?.id;
    if (main == null || second == null || main === second) {
      fail('같은 로컬 DB의 서로 다른 테스트 계정 두 개가 필요합니다.');
    }

    if (fixture !== 'friend-request') {
      // InviteActiveDay는 수락 행과 함께 삭제된다. 기기·신원별 보상 내역은 계정에 귀속되지 않는다.
      await database.query(
        `WITH removed AS (
          DELETE FROM "InviteRedemption" WHERE "inviterId" = $1 AND "inviteeId" = $2 RETURNING "id"
        )
        DELETE FROM "Notification" WHERE "userId" = $1 AND "metadata"->>'redemptionId' IN (SELECT "id" FROM removed)`,
        [main, second],
      );
    }

    if (fixture !== 'invitation') {
      // 24시간 중복 방지는 알림과 해당 이벤트의 pg-boss 작업 양쪽에 적용된다.
      await database.query(
        `DELETE FROM "Notification" WHERE "userId" = $1 AND "friendId" = $2 AND "type" = 'FOLLOW_NEW'`,
        [main, second],
      );
      await database.query(
        `DELETE FROM pgboss.job
         WHERE name = 'notification.v1' AND singleton_key = $1 AND state <> 'active'`,
        [`follow-new-${second}-${main}`],
      );
    }

    if (fixture === 'all') {
      await database.query(
        'DELETE FROM "Follow" WHERE ("followerId", "followingId") IN (($1, $2), ($2, $1))',
        [main, second],
      );
    }
  });
}

async function deleteAccounts(target: Target): Promise<void> {
  const entries = readEnvFile();
  const emails = ACCOUNT_ROLES.flatMap((role) => {
    const email = entries.get(ENV_KEYS[role].email);
    return email ? [requireTestEmail(role, email)] : [];
  });
  if (emails.length === 0) {
    return;
  }
  await withTransaction(target, async (database) => {
    const { rows } = await database.query<{ id: string }>(
      'SELECT "id" FROM "User" WHERE "email" = ANY($1::text[]) ORDER BY "id" FOR UPDATE',
      [emails],
    );
    const userIds = rows.map((user) => user.id);
    // RESTRICT 외래키만 먼저 정리하고 나머지는 스키마의 CASCADE·SET NULL을 따른다.
    await database.query('DELETE FROM "TodoCommentLike" WHERE "userId" = ANY($1::text[])', [
      userIds,
    ]);
    await database.query('DELETE FROM "TodoComment" WHERE "authorId" = ANY($1::text[])', [userIds]);
    await database.query('DELETE FROM "Todo" WHERE "userId" = ANY($1::text[])', [userIds]);
    await database.query('DELETE FROM "TodoSeries" WHERE "userId" = ANY($1::text[])', [userIds]);
    await database.query('DELETE FROM "User" WHERE "id" = ANY($1::text[])', [userIds]);
  });
  for (const role of ACCOUNT_ROLES) {
    for (const key of Object.values(ENV_KEYS[role])) {
      entries.delete(key);
    }
  }
  writeEnvFile(entries);
}

if (import.meta.main) {
  loadWorkspaceEnv();
  const target = resolveTarget();
  process.stdout.write(`[e2e:accounts] ${target.label}\n`);
  switch (process.argv[2]) {
    case 'create':
      await createAccounts(target);
      break;
    case 'reset':
      await resetFixture('all');
      break;
    case 'delete':
      await deleteAccounts(target);
      break;
    default:
      fail('사용: pnpm e2e:accounts <create|reset|delete>');
  }
}
