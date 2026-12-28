import { randomBytes } from 'node:crypto';

import { readEnvFile, writeEnvFile } from './environment-file.ts';
import {
  accountEmailSchema,
  connectDatabase,
  deleteLocalUsers,
  type LocalTarget,
  resolveLocalTarget,
  withTransaction,
} from './local-database.ts';
import { loadWorkspaceEnv, ENV_FILE } from './workspace.ts';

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

function fail(message: string): never {
  throw new Error('[e2e:accounts] ' + message);
}

export function requireTestEmail(role: AccountRole, email: string | undefined): string {
  if (
    email == null ||
    !accountEmailSchema.safeParse(email).success ||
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

async function createAccounts(target: LocalTarget): Promise<void> {
  const stamp = Date.now();
  const entries = readEnvFile(ENV_FILE);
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
      writeEnvFile(ENV_FILE, entries);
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

export async function resetFixture(fixture: Fixture): Promise<void> {
  const target = resolveLocalTarget(process.env.MAESTRO_API_URL);
  const mainEmail = requireTestEmail('main', process.env.MAESTRO_MAIN_EMAIL);
  const secondEmail = requireTestEmail('second', process.env.MAESTRO_SECOND_EMAIL);
  const database = await connectDatabase(target.databaseUrl);
  try {
    await withTransaction(database, async () => {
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
  } finally {
    await database.end();
  }
}

async function deleteAccounts(target: LocalTarget): Promise<void> {
  const entries = readEnvFile(ENV_FILE);
  const emails = ACCOUNT_ROLES.flatMap((role) => {
    const email = entries.get(ENV_KEYS[role].email);
    return email ? [requireTestEmail(role, email)] : [];
  });
  if (emails.length === 0) {
    return;
  }
  const database = await connectDatabase(target.databaseUrl);
  try {
    await deleteLocalUsers(database, emails);
  } finally {
    await database.end();
  }
  for (const role of ACCOUNT_ROLES) {
    for (const key of Object.values(ENV_KEYS[role])) {
      entries.delete(key);
    }
  }
  writeEnvFile(ENV_FILE, entries);
}

if (import.meta.main) {
  loadWorkspaceEnv();
  const target = resolveLocalTarget(process.env.MAESTRO_API_URL);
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
