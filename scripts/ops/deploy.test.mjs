import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const target = 'a'.repeat(40);
const previous = 'b'.repeat(40);
const registry = 'ghcr.io/aiddoo/aido-platform';

function createDeployment(t, { contract = 0 } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'aido-handoff-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = (path) => join(root, path);
  const read = (path) => readFileSync(file(path), 'utf8').trim();
  const write = (path, text) => writeFileSync(file(path), text);
  for (const folder of ['bin', 'scripts/ops', 'apps/api']) {
    mkdirSync(file(folder), { recursive: true });
  }
  copyFileSync(new URL('../deploy.sh', import.meta.url), file('scripts/deploy.sh'));
  copyFileSync(
    new URL('worker-contract.sh', import.meta.url),
    file('scripts/ops/worker-contract.sh'),
  );
  copyFileSync(new URL('fixtures/deploy-command.sh', import.meta.url), file('command'));
  chmodSync(file('command'), 0o700);
  for (const name of ['git', 'docker', 'sudo', 'curl', 'stat', 'pgrep', 'sleep', 'flock', 'comm']) {
    symlinkSync(file('command'), file('bin/' + name));
  }
  write('apps/api/.env', '');
  write('apps/api/.env.migrate', '');
  write('upstream', 'server 127.0.0.1:8080;\n');
  write('nginx.pid', '1\n');
  write('workers', '1\n');
  write('reloads', '0\n');
  write('events', '');
  write('last_deployed_sha', previous);
  const role = contract === 0 ? '' : 'worker';
  write('blue', `${registry}-api:${previous}|${contract}|${role}|enabled`);
  if (contract > 0) {
    write('worker_contract', String(contract));
  }
  const deploy = (failure = '') =>
    spawnSync('bash', ['scripts/deploy.sh'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 25_000,
      env: {
        PATH: file('bin') + ':' + process.env.PATH,
        HOME: root,
        STATE_DIR: root,
        UPSTREAM_FILE: file('upstream'),
        NGINX_PID_FILE: file('nginx.pid'),
        DEPLOY_SHA: target,
        FORCE_DEPLOY: '1',
        FAIL_AT: failure,
        REGISTRY: registry,
      },
    });
  return { deploy, read, write, has: (path) => existsSync(file(path)) };
}

test('구 워커를 내리기 전에는 임시 API만 열고 새 워커를 확인한 뒤 배포 SHA를 기록한다', (t) => {
  // Given
  const host = createDeployment(t);

  // When
  const result = host.deploy();

  // Then
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(host.read('events').split('\n'), [
    'reload 1',
    'migrate',
    'start green handoff',
    'reload 2',
    'stop blue',
    'start blue worker',
    'reload 3',
    'stop green',
  ]);
  assert.equal(host.read('last_deployed_sha'), target);
  assert.equal(host.read('worker_contract'), '1');
  assert.equal(host.has('green'), false);
  assert.match(host.read('blue'), /\|worker\|enabled$/);
});

test('같은 작업 계약을 쓰는 다음 배포는 한 번만 전환한다', (t) => {
  // Given
  const host = createDeployment(t, { contract: 1 });

  // When
  const result = host.deploy();

  // Then
  assert.equal(result.status, 0, result.stderr);
  assert.equal(host.read('upstream'), 'server 127.0.0.1:8081;');
  assert.doesNotMatch(host.read('events'), /handoff/);
  assert.equal(host.has('blue'), false);
});

for (const failure of ['drain', 'comparison', 'reload', 'stop']) {
  test(`${failure} 실패로 이전 요청 또는 종료를 확인하지 못하면 두 슬롯을 유지한다`, (t) => {
    // Given
    const host = createDeployment(t);

    // When
    const result = host.deploy(failure);

    // Then
    assert.equal(result.status, 1, result.stderr);
    assert.equal(host.has('green'), true);
    assert.equal(host.has('blue'), true);
    assert.equal(host.read('last_deployed_sha'), previous);
    assert.doesNotMatch(host.read('events'), /start \w+ worker/);
  });
}

for (const [failure, restored] of [
  ['handoff-health', 8080],
  ['worker-health', 8081],
]) {
  test(`${failure} 장애 시 정상 슬롯으로 응답을 돌리고 다음 배포에서 교체를 마친다`, (t) => {
    // Given
    const host = createDeployment(t);

    // When
    const failed = host.deploy(failure);

    // Then
    assert.equal(failed.status, 1, failed.stderr);
    assert.equal(host.read('upstream'), `server 127.0.0.1:${restored};`);
    assert.equal(host.has('blue') && host.has('green'), true);
    assert.equal(host.read('last_deployed_sha'), previous);
    const resumed = host.deploy();
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.equal(host.read('last_deployed_sha'), target);
    assert.equal(host.has('green'), false);
  });
}

test('전환 직후 배포가 끊긴 경우 남아 있는 정상 슬롯으로 라우팅을 복구한다', (t) => {
  // Given
  const host = createDeployment(t);
  host.write('green', `${registry}-api:${target}|1|handoff|enabled`);
  host.write('upstream', 'server 127.0.0.1:8081;\n');

  // When
  const result = host.deploy('live-health');

  // Then
  assert.equal(result.status, 1, result.stderr);
  assert.equal(host.read('upstream'), 'server 127.0.0.1:8080;');
  assert.equal(host.read('events'), 'reload 1');
  assert.equal(host.read('last_deployed_sha'), previous);
});

test('워커 기동 실패 후 다시 배포하면 임시 API를 살려 둔 채 소비를 복구한다', (t) => {
  // Given
  const host = createDeployment(t);
  const failed = host.deploy('worker');
  assert.equal(failed.status, 1, failed.stderr);
  assert.equal(host.read('last_deployed_sha'), previous);
  assert.equal(host.read('worker_contract'), '1');
  assert.match(host.read('green'), /\|handoff\|/);
  assert.equal(host.read('upstream'), 'server 127.0.0.1:8081;');

  // When
  const resumed = host.deploy();

  // Then
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.equal(host.read('last_deployed_sha'), target);
  assert.equal(host.read('events').split('start green handoff').length, 2);
  assert.equal(host.has('green'), false);
});

test('교체 중 이미 시작한 정상 워커는 재실행할 때 중지하지 않는다', (t) => {
  // Given
  const host = createDeployment(t);
  host.write('worker_contract', '1');
  host.write('green', `${registry}-api:${target}|1|handoff|enabled`);
  host.write('blue', `${registry}-api:${target}|1|worker|enabled`);
  host.write('upstream', 'server 127.0.0.1:8081;');

  // When
  const result = host.deploy();

  // Then
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(host.read('events'), /stop blue|start/);
  assert.equal(host.read('upstream'), 'server 127.0.0.1:8080;');
  assert.equal(host.read('last_deployed_sha'), target);
});

test('최소 작업 계약이 높거나 손상된 경우 강제 롤백도 migration 전에 거절한다', (t) => {
  for (const minimum of ['2', '', 'broken']) {
    // Given
    const host = createDeployment(t);
    host.write('worker_contract', minimum);

    // When
    const result = host.deploy();

    // Then
    assert.equal(result.status, 1, result.stderr);
    assert.equal(host.read('events'), '');
    assert.equal(host.read('last_deployed_sha'), previous);
  }
});
