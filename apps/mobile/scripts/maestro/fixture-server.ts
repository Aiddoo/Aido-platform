import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { json } from 'node:stream/consumers';

import { z } from 'zod';

import { resetFixture } from './accounts.ts';
import { type MaestroSetup, WORKSPACE_DIR } from './workspace.ts';

const pushRequestSchema = z.object({
  template: z.literal('friend-request'),
  alert: z.object({ title: z.string(), body: z.string() }),
  data: z.object({
    notificationId: z.int().positive(),
    context: z.record(z.string(), z.unknown()),
  }),
});
const templateSchema = z.object({
  aps: z.record(z.string(), z.unknown()),
  body: z.record(z.string(), z.unknown()),
});

async function pushToSimulator(request: IncomingMessage, deviceId: string): Promise<number> {
  const maxPushBytes = 16 * 1024;
  const size = Number(request.headers['content-length']);
  if (!Number.isSafeInteger(size) || size <= 0 || size > maxPushBytes) {
    return 413;
  }
  const result = pushRequestSchema.safeParse(await json(request).catch(() => null));
  if (!result.success) {
    return 400;
  }
  const { template, alert, data } = result.data;
  const base = templateSchema.parse(
    JSON.parse(readFileSync(join(WORKSPACE_DIR, 'push', template + '.json'), 'utf8')),
  );
  // Expo의 data는 APNs payload의 body에 실린다.
  const payload = { aps: { ...base.aps, alert }, body: { ...base.body, ...data } };
  const pushed = spawnSync('xcrun', ['simctl', 'push', deviceId, 'com.aido.mobile.dev', '-'], {
    input: JSON.stringify(payload),
    stdio: ['pipe', 'inherit', 'inherit'],
    timeout: 15000,
  });
  return pushed.status === 0 ? 204 : 500;
}

export async function startFixtureServer(setup: MaestroSetup) {
  if (!setup.invitation && !setup.friendRequest && !setup.push) {
    return null;
  }

  // 실행마다 주소를 새로 만들고 외부에서 계정·DB·기기 식별자를 받지 않는다.
  const path = '/' + randomUUID();
  async function handle(request: IncomingMessage): Promise<number> {
    if (request.method !== 'POST' || request.headers.origin != null) {
      return 403;
    }
    if (setup.invitation && request.url === path + '/invitation') {
      await resetFixture('invitation');
      return 204;
    }
    if (setup.friendRequest && request.url === path + '/friend-request') {
      await resetFixture('friend-request');
      return 204;
    }
    if (setup.push && request.url === path + '/push') {
      return pushToSimulator(request, setup.deviceId);
    }
    return 404;
  }

  const server = createServer({ requestTimeout: 15000 }, (request, response) => {
    handle(request).then(
      (status) => response.writeHead(status).end(),
      () => {
        process.stderr.write('[e2e] 테스트 계정과 로컬 DB, pg-boss 작업 스키마를 확인하세요.\n');
        response.writeHead(500).end();
      },
    );
  });
  const host = '127.0.0.1';
  server.listen(0, host);
  await once(server, 'listening');
  const address = server.address();
  if (address == null || typeof address === 'string') {
    server.close();
    throw new Error('Maestro 로컬 포트를 열 수 없습니다.');
  }
  return {
    url: `http://${host}:${address.port}${path}`,
    [Symbol.asyncDispose]: () => server[Symbol.asyncDispose](),
  };
}
