import { Client } from 'pg';
import { z } from 'zod';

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
export interface LocalTarget {
  apiUrl: string;
  databaseUrl: string;
  label: string;
}

export function resolveLocalTarget(
  apiUrl = DEFAULT_API_URL,
  databaseUrl = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
): LocalTarget {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('NODE_ENV=production에서는 실행하지 않습니다.');
  }

  let api: URL;
  let db: URL;
  try {
    api = new URL(apiUrl);
    db = new URL(databaseUrl);
  } catch {
    throw new Error('API 주소 또는 DATABASE_URL을 해석할 수 없습니다.');
  }

  if (
    api.protocol !== 'http:' ||
    api.username ||
    api.password ||
    api.pathname !== '/' ||
    api.search ||
    api.hash ||
    !LOCAL_HOSTS.has(api.hostname.toLowerCase())
  ) {
    throw new Error(`로컬 HTTP API만 허용합니다. 현재 host: ${api.hostname}`);
  }
  if (
    !['postgres:', 'postgresql:'].includes(db.protocol) ||
    !LOCAL_HOSTS.has(db.hostname.toLowerCase())
  ) {
    throw new Error(`로컬 PostgreSQL만 허용합니다. 현재 host: ${db.hostname}`);
  }
  if (db.search || db.hash) {
    throw new Error(
      'DB 주소의 호스트·데이터베이스를 덮어쓸 수 있는 추가 옵션은 허용하지 않습니다.',
    );
  }
  const dbName = decodeURIComponent(db.pathname.slice(1));
  if (!/^[a-zA-Z0-9_-]+$/.test(dbName) || /prod/i.test(dbName)) {
    throw new Error('DATABASE_URL의 database 이름이 비었거나 prod를 포함합니다.');
  }

  // 비밀번호·사용자 이름은 출력하지 않는다
  return { apiUrl: api.origin, databaseUrl, label: `api=${api.host} db=${db.host}/${dbName}` };
}

export async function connectDatabase(databaseUrl: string): Promise<Client> {
  const client = new Client({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5000,
    options: '-c timezone=UTC',
  });
  await client.connect();
  return client;
}

export async function withTransaction(database: Client, run: () => Promise<void>): Promise<void> {
  try {
    await database.query('BEGIN');
    await database.query("SET LOCAL lock_timeout = '3s'");
    await run();
    await database.query('COMMIT');
  } catch (error) {
    await database.query('ROLLBACK');
    throw error;
  }
}

export const demoEmailSchema = z.email().endsWith('@demo.aido.kr');
export const accountEmailSchema = z.email().regex(/^maestro-(main|second)\+\d+@example\.test$/);

export async function deleteLocalUsers(database: Client, emails: string[]) {
  if (emails.length === 0) {
    return;
  }
  z.array(z.union([demoEmailSchema, accountEmailSchema])).parse(emails);
  await withTransaction(database, async () => {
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
}
