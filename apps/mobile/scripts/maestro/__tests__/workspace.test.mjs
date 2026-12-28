import assert from 'node:assert/strict';
import { test } from 'node:test';

import { requireTestEmail } from '../accounts.ts';
import { startFixtureServer } from '../fixture-server.ts';
import { resolveSetup } from '../workspace.ts';

test('음성·스모크만 고르면 두 계정이 있어도 DB 초기화와 로컬 서버가 필요 없다', async () => {
  // Given
  const parameters = ['--include-tags', 'voice,smoke'];

  // When
  const setup = resolveSetup(parameters);

  // Then
  assert.equal(await startFixtureServer(setup), null);
});

test('서로 다른 포함 태그는 합치고 제외 태그는 필요한 준비까지 뺀다', () => {
  // Given
  const parameters = [
    '--include-tags=invite',
    '--include-tags',
    'notification',
    '--exclude-tags=ios-only',
  ];

  // When
  const setup = resolveSetup(parameters);

  // Then
  assert.deepEqual(setup, {
    invitation: true,
    friendRequest: true,
    push: false,
    deviceId: 'booted',
  });
});

test('푸시 시나리오는 한 시뮬레이터에서 요청 알림만 준비한다', () => {
  // Given
  const parameters = ['--include-tags=cold-start', '--udid=one'];

  // When
  const setup = resolveSetup(parameters);

  // Then
  assert.deepEqual(setup, { invitation: false, friendRequest: true, push: true, deviceId: 'one' });
  assert.throws(() => resolveSetup(['--include-tags=push', '--device=one,two']), /시뮬레이터 하나/);
});

test('로컬 도구에 선택하지 않은 데이터 정리나 임의 푸시를 요청할 수 없다', async () => {
  // Given
  await using server = await startFixtureServer(resolveSetup(['--include-tags=invite']));
  assert.ok(server);

  // When
  const response = await fetch(server.url + '/push', { method: 'POST' });
  const foreign = await fetch(server.url + '/invitation', {
    method: 'POST',
    headers: { Origin: 'https://example.test' },
  });

  // Then
  assert.equal(response.status, 404);
  assert.equal(foreign.status, 403);
});

test('다른 사용자의 이메일이나 역할이 뒤바뀐 테스트 계정으로 초기화할 수 없다', () => {
  // Given
  const email = 'maestro-main+1700000000000@example.test';

  // When
  const accepted = requireTestEmail('main', email);

  // Then
  assert.equal(accepted, email);
  assert.throws(() => requireTestEmail('second', email), /second/);
  assert.throws(() => requireTestEmail('main', 'user@example.test'), /main/);
});
