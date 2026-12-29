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
const tools = 'c'.repeat(40);
const registry = 'ghcr.io/aiddoo/aido-platform';
const apiDigest = 'sha256:' + '1'.repeat(64);
const migrateDigest = 'sha256:' + '2'.repeat(64);
const apiRef = `${registry}-api@${apiDigest}`;
const migrateRef = `${registry}-migrate@${migrateDigest}`;
const apiId = 'sha256:' + '3'.repeat(64);
const migrateId = 'sha256:' + '4'.repeat(64);
const previousId = 'sha256:' + '5'.repeat(64);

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
  write('apps/api/.env', 'DATABASE_URL=postgresql://app@db/app\n');
  write('apps/api/.env.migrate', 'DATABASE_URL=postgresql://owner@db/app\n');
  write('tools-sha', tools);
  write('target-contract', read('scripts/ops/worker-contract.sh'));
  write('inventory', '');
  write('stale-tag', `${previousId}|linux/arm64|${registry}-api@${previousId}`);
  for (const [image, ref, id] of [
    ['api', apiRef, apiId],
    ['migrate', migrateRef, migrateId],
  ]) {
    write(`${image}-ref`, ref);
    write(`${image}-compose`, ref);
    write(`remote-${image}`, `${id}|linux/arm64|${ref}`);
    write(`cache-${image}`, read(`remote-${image}`));
  }
  write('upstream', 'server 127.0.0.1:8080;\n');
  write('loaded-upstream', read('upstream'));
  write('nginx.pid', '1\n');
  write('workers', '1\n');
  write('reloads', '0\n');
  write('events', '');
  write('last_deployed_sha', previous);
  const role = contract === 0 ? '' : 'worker';
  write('blue', `${registry}-api:${previous}|${previousId}|${contract}|${role}|enabled`);
  if (contract > 0) {
    write('worker_contract', String(contract));
  }
  const deploy = (failure = '', overrides = {}) =>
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
        DEPLOY_TOOLS_SHA: tools,
        API_DIGEST: apiDigest,
        MIGRATE_DIGEST: migrateDigest,
        FAIL_AT: failure,
        REGISTRY: registry,
        ...overrides,
      },
    });
  return {
    deploy,
    read,
    write,
    remove: (path) => rmSync(file(path)),
    has: (path) => existsSync(file(path)),
  };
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
  assert.equal(host.read('blue'), `${apiRef}|${apiId}|1|worker|enabled`);
  assert.ok(host.read('history.log').endsWith(`deployed blue ${apiDigest} ${migrateDigest}`));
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

test('최초 배포로 두 슬롯이 모두 비어 있으면 새 워커로 응답을 시작한다', (t) => {
  // Given
  const host = createDeployment(t);
  host.remove('blue');
  host.remove('last_deployed_sha');

  // When
  const result = host.deploy();

  // Then
  assert.equal(result.status, 0, result.stderr);
  assert.equal(host.read('loaded-upstream'), 'server 127.0.0.1:8081;');
  assert.equal(host.read('green'), `${apiRef}|${apiId}|1|worker|enabled`);
  assert.equal(host.read('last_deployed_sha'), target);
});

test('같은 SHA의 환경을 다시 반영할 때도 새 슬롯을 확인한 뒤 바꾼다', (t) => {
  // Given
  const host = createDeployment(t, { contract: 1 });
  host.write('last_deployed_sha', target);
  host.write('blue', `${apiRef}|${apiId}|1|worker|enabled`);

  // When
  const result = host.deploy();

  // Then
  assert.equal(result.status, 0, result.stderr);
  assert.equal(host.read('green'), `${apiRef}|${apiId}|1|worker|enabled`);
  assert.equal(host.has('blue'), false);
  assert.equal(host.read('upstream'), 'server 127.0.0.1:8081;');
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
    if (failure !== 'stop') {
      assert.equal(host.read('upstream'), 'server 127.0.0.1:8080;');
      assert.equal(host.read('loaded-upstream'), host.read('upstream'));
    }
  });
}

for (const [failure, restored] of [
  ['handoff-health', 8080],
  ['handoff-redirect', 8080],
  ['handoff-port', 8080],
  ['drain-port', 8080],
  ['replacement', 8080],
  ['worker-health', 8081],
  ['worker-inspect', 8081],
]) {
  test(`${failure} 장애 시 정상 슬롯으로 응답을 돌리고 다음 배포에서 교체를 마친다`, (t) => {
    // Given
    const host = createDeployment(t);

    // When
    const failed = host.deploy(failure);

    // Then
    assert.equal(failed.status, 1, failed.stderr);
    assert.equal(host.read('upstream'), `server 127.0.0.1:${restored};`);
    assert.equal(host.read('loaded-upstream'), host.read('upstream'));
    assert.equal(host.has('blue') && host.has('green'), true);
    assert.equal(host.read('last_deployed_sha'), previous);
    assert.equal(host.has('history.log'), false);
    const resumed = host.deploy();
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.equal(host.read('last_deployed_sha'), target);
    assert.equal(host.has('green'), false);
    assert.equal(host.read('loaded-upstream'), 'server 127.0.0.1:8080;');
  });
}

for (const failure of ['live-health', 'live-inspect']) {
  test(`중단된 digest 슬롯의 ${failure} 실패 시 pull 전에 기존 SHA 슬롯으로 복구한다`, (t) => {
    // Given
    const host = createDeployment(t);
    host.write('green', `${apiRef}|${apiId}|1|handoff|enabled`);
    host.write('upstream', 'server 127.0.0.1:8081;\n');
    host.write('loaded-upstream', host.read('upstream'));
    host.remove('cache-api');
    host.remove('remote-api');

    // When
    const result = host.deploy(failure, { GHCR_TOKEN: 'fixture-token' });

    // Then
    assert.equal(result.status, 1, result.stderr);
    assert.equal(host.read('upstream'), 'server 127.0.0.1:8080;');
    assert.equal(host.read('loaded-upstream'), host.read('upstream'));
    assert.equal(host.read('events'), 'reload 1');
    assert.equal(host.read('last_deployed_sha'), previous);
  });
}

test('배포 잠금을 얻지 못하면 다른 배포의 라우팅을 바꾸지 않는다', (t) => {
  // Given
  const host = createDeployment(t);
  host.write('upstream', 'server 127.0.0.1:8081;\n');

  // When
  const result = host.deploy('locked');

  // Then
  assert.equal(result.status, 1, result.stderr);
  assert.equal(host.read('upstream'), 'server 127.0.0.1:8081;');
  assert.equal(host.read('events'), '');
  assert.equal(host.read('last_deployed_sha'), previous);
});

test('복구 reload가 실패해도 다음 실행은 이미지 다운로드 전에 기존 설정을 반영한다', (t) => {
  // Given
  const host = createDeployment(t);
  const failed = host.deploy('restore-reload');
  assert.equal(failed.status, 1, failed.stderr);
  assert.equal(host.read('upstream'), 'server 127.0.0.1:8080;');
  assert.equal(host.read('loaded-upstream'), 'server 127.0.0.1:8081;');
  host.remove('cache-migrate');
  host.remove('remote-migrate');

  // When
  const retried = host.deploy('', { GHCR_TOKEN: 'fixture-token' });

  // Then
  assert.notEqual(retried.status, 0);
  assert.equal(host.read('loaded-upstream'), 'server 127.0.0.1:8080;');
  assert.ok(host.read('events').endsWith(`reload 4\npull ${migrateRef}`));
  assert.equal(host.has('blue') && host.has('green'), true);
  assert.equal(host.read('last_deployed_sha'), previous);
  assert.equal(host.has('history.log'), false);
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
  host.write('green', `${apiRef}|${apiId}|1|handoff|enabled`);
  host.write('blue', `${registry}-api:${target}|${apiId}|1|worker|enabled`);
  host.write('upstream', 'server 127.0.0.1:8081;');

  // When
  const result = host.deploy();

  // Then
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(host.read('events'), /stop blue|start/);
  assert.equal(host.read('upstream'), 'server 127.0.0.1:8080;');
  assert.equal(host.read('last_deployed_sha'), target);
});

test('재개 중 migration이 끝날 때 응답 워커의 포트가 사라지면 임시 API를 유지한다', (t) => {
  // Given
  const host = createDeployment(t, { contract: 1 });
  host.write('blue', `${registry}-api:${target}|${apiId}|1|worker|enabled`);
  host.write('green', `${apiRef}|${apiId}|1|handoff|enabled`);

  // When
  const failed = host.deploy('migration-port');

  // Then
  assert.equal(failed.status, 1, failed.stderr);
  assert.equal(host.read('loaded-upstream'), 'server 127.0.0.1:8081;');
  assert.equal(host.read('events'), 'reload 1\nmigrate\nreload 2');
  assert.equal(host.read('last_deployed_sha'), previous);
  const resumed = host.deploy();
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.equal(host.read('loaded-upstream'), 'server 127.0.0.1:8080;');
  assert.doesNotMatch(host.read('events'), /stop blue|start/);
  assert.equal(host.read('last_deployed_sha'), target);
});

test('최소 작업 계약이 높거나 손상된 경우 강제 롤백도 migration 전에 거절한다', (t) => {
  for (const minimum of ['2', '', 'broken']) {
    // Given
    const host = createDeployment(t);
    host.write('worker_contract', minimum);

    // When
    const result = host.deploy('', { FORCE_DEPLOY: '1' });

    // Then
    assert.equal(result.status, 1, result.stderr);
    assert.equal(host.read('events'), '');
    assert.equal(host.read('last_deployed_sha'), previous);
  }
});

test('같은 SHA 태그가 있어도 캐시에 없는 digest만 받아 소유자 migration 뒤에 교체한다', (t) => {
  // Given
  const host = createDeployment(t, { contract: 1 });
  host.remove('cache-api');

  // When
  const result = host.deploy('', { GHCR_TOKEN: 'fixture-token' });

  // Then
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(host.read('events').split('\n'), [
    'reload 1',
    `pull ${apiRef}`,
    'migrate',
    'start green worker',
    'reload 2',
    'stop blue',
  ]);
  assert.equal(host.read('green'), `${apiRef}|${apiId}|1|worker|enabled`);
  assert.doesNotMatch(result.stdout + result.stderr, /fixture-token|postgresql:/);
});

test('한쪽 이미지가 원격에도 없으면 migration과 슬롯 전환 없이 멈춘 뒤 다시 받을 수 있다', (t) => {
  // Given
  const host = createDeployment(t, { contract: 1 });
  const remote = host.read('remote-migrate');
  host.remove('cache-migrate');
  host.remove('remote-migrate');
  const credentials = { GHCR_TOKEN: 'fixture-token' };

  // When
  const failed = host.deploy('', credentials);

  // Then
  assert.notEqual(failed.status, 0);
  assert.equal(host.read('events'), `reload 1\npull ${migrateRef}`);
  assert.equal(host.read('last_deployed_sha'), previous);
  host.write('remote-migrate', remote);
  const retried = host.deploy('', credentials);
  assert.equal(retried.status, 0, retried.stderr);
  assert.equal(host.read('last_deployed_sha'), target);
});

for (const [kind, field, damaged] of [
  ['api', 'digest', `${apiId}|linux/arm64|${registry}-api@${migrateDigest}`],
  ['migrate', '플랫폼', `${migrateId}|linux/amd64|${migrateRef}`],
  ['api', '이미지 ID', `bad-id|linux/arm64|${apiRef}`],
]) {
  test(`pull 뒤 ${kind}의 ${field} 검증에 실패하면 기존 슬롯을 유지한다`, (t) => {
    // Given
    const host = createDeployment(t, { contract: 1 });
    host.remove(`cache-${kind}`);
    host.write(`remote-${kind}`, damaged);

    // When
    const result = host.deploy('', { GHCR_TOKEN: 'fixture-token', FORCE_DEPLOY: '1' });

    // Then
    assert.notEqual(result.status, 0);
    assert.equal(host.read('events'), `reload 1\npull ${kind === 'api' ? apiRef : migrateRef}`);
    assert.equal(host.has('blue'), true);
    assert.equal(host.read('last_deployed_sha'), previous);
  });
}

for (const [reason, path, value] of [
  ['API 태그 사용', 'api-compose', `${registry}-api:${target}`],
  ['migrate 태그 사용', 'migrate-compose', `${registry}-migrate:${target}`],
  ['소유자 주소 누락', 'apps/api/.env.migrate', 'JOB_SCHEMA=pgboss\n'],
  ['작업 계약 누락', 'target-contract', 'echo old-deploy\n'],
  ['미지원 작업 계약', 'target-contract', 'AIDO_WORKER_CONTRACT=2\n'],
  ['꺼진 워커', 'blue', `${apiRef}|${apiId}|1|worker|disabled`],
  ['digest와 다른 이미지 ID', 'blue', `${apiRef}|${previousId}|1|worker|enabled`],
  ['다른 저장소', 'blue', `other.example/api@${apiDigest}|${apiId}|1|worker|enabled`],
]) {
  test(`${reason} 상태이면 강제 배포도 migration을 시작하지 않는다`, (t) => {
    // Given
    const host = createDeployment(t, { contract: 1 });
    host.write(path, value);

    // When
    const result = host.deploy('', { FORCE_DEPLOY: '1' });

    // Then
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(host.read('events'), /migrate|start|stop/);
    assert.equal(host.read('upstream'), 'server 127.0.0.1:8080;');
    assert.equal(host.read('last_deployed_sha'), previous);
  });
}

test('SHA 태그가 같은 대기 워커라도 검증한 이미지 ID가 다르면 재개하지 않는다', (t) => {
  // Given
  const host = createDeployment(t, { contract: 1 });
  host.write('green', `${apiRef}|${apiId}|1|handoff|enabled`);
  host.write('blue', `${registry}-api:${target}|${previousId}|1|worker|enabled`);
  host.write('upstream', 'server 127.0.0.1:8081;');

  // When
  const result = host.deploy('', { FORCE_DEPLOY: '1' });

  // Then
  assert.equal(result.status, 1, result.stderr);
  assert.equal(host.read('events'), 'reload 1');
  assert.equal(host.read('upstream'), 'server 127.0.0.1:8081;');
});

test('과거 SHA 롤백은 현재 배포 도구와 검증된 이미지 쌍으로만 진행한다', (t) => {
  // Given
  const host = createDeployment(t, { contract: 1 });
  host.write('blue', `${registry}-api@${previousId}|${previousId}|1|worker|enabled`);
  host.write('target-contract', 'AIDO_WORKER_CONTRACT=1\nexit 42\n');

  // When
  const blocked = host.deploy('rollback');
  const events = host.read('events');
  const rollback = host.deploy('rollback', { FORCE_DEPLOY: '1' });

  // Then
  assert.equal(blocked.status, 1, blocked.stderr);
  assert.equal(events, '');
  assert.equal(rollback.status, 0, rollback.stderr);
  assert.equal(host.read('last_deployed_sha'), target);
  assert.equal(host.read('green'), `${apiRef}|${apiId}|1|worker|enabled`);
});

for (const [failure, overrides] of [
  ['off-main', {}],
  ['migrate-id', {}],
  ['invalid-api', { API_DIGEST: `${apiDigest}\nother` }],
  ['missing-migrate', { MIGRATE_DIGEST: '' }],
  ['wrong-tools', { DEPLOY_TOOLS_SHA: previous }],
]) {
  test(`${failure}이면 강제 전환도 migration 전 거부한다`, (t) => {
    // Given
    const host = createDeployment(t, { contract: 1 });

    // When
    const result = host.deploy(failure, { ...overrides, FORCE_DEPLOY: '1' });

    // Then
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(host.read('events'), /migrate|start|stop/);
    assert.equal(host.has('blue'), true);
    assert.equal(host.read('last_deployed_sha'), previous);
  });
}

test('migration이 실패하면 기존 API로 계속 응답하며 다음 배포 때 다시 실행한다', (t) => {
  // Given
  const host = createDeployment(t, { contract: 1 });

  // When
  const failed = host.deploy('migrate');

  // Then
  assert.equal(failed.status, 1, failed.stderr);
  assert.equal(host.read('events'), 'reload 1\nmigrate');
  assert.equal(host.has('migrate'), false);
  assert.equal(host.read('upstream'), 'server 127.0.0.1:8080;');
  assert.equal(host.read('last_deployed_sha'), previous);
  const retried = host.deploy();
  assert.equal(retried.status, 0, retried.stderr);
  assert.equal(host.read('last_deployed_sha'), target);
});

for (const failure of ['api-id', 'wrong-role']) {
  test(`새 슬롯이 ${failure}이면 Nginx를 넘기지 않는다`, (t) => {
    // Given
    const host = createDeployment(t, { contract: 1 });

    // When
    const result = host.deploy(failure);

    // Then
    assert.equal(result.status, 1, result.stderr);
    assert.equal(host.read('upstream'), 'server 127.0.0.1:8080;');
    assert.doesNotMatch(host.read('events'), /start green|reload 2|stop blue/);
    assert.equal(host.read('last_deployed_sha'), previous);
  });
}

test('전환 뒤 실제 컨테이너의 이미지 ID가 달라지면 성공을 기록하지 않는다', (t) => {
  // Given
  const host = createDeployment(t, { contract: 1 });

  // When
  const result = host.deploy('final-id');

  // Then
  assert.equal(result.status, 1, result.stderr);
  assert.equal(host.read('last_deployed_sha'), previous);
  assert.equal(host.has('history.log'), false);
});

test('정리할 때 직전 배포의 태그와 두 digest를 남기고 그보다 오래된 이미지만 지운다', (t) => {
  // Given
  const host = createDeployment(t, { contract: 1 });
  const previousApi = 'sha256:' + '6'.repeat(64);
  const previousMigrate = 'sha256:' + '7'.repeat(64);
  const expired = 'sha256:' + '8'.repeat(64);
  const expiredSha = 'd'.repeat(40);
  host.write('history.log', `date bbbbbbbbb deployed blue ${previousApi} ${previousMigrate}`);
  host.write(
    'inventory',
    [
      `${registry}-api <none> ${apiDigest}`,
      `${registry}-migrate <none> ${migrateDigest}`,
      `${registry}-api <none> ${previousApi}`,
      `${registry}-migrate <none> ${previousMigrate}`,
      `${registry}-api ${previous} <none>`,
      `${registry}-api ${expiredSha} <none>`,
      `${registry}-migrate <none> ${expired}`,
      `${registry}-other <none> ${expired}`,
      '',
    ].join('\n'),
  );

  // When
  const result = host.deploy();

  // Then
  assert.equal(result.status, 0, result.stderr);
  const pruned = host
    .read('events')
    .split('\n')
    .filter((line) => line.startsWith('prune '));
  assert.deepEqual(pruned, [
    `prune ${registry}-api:${expiredSha}`,
    `prune ${registry}-migrate@${expired}`,
  ]);
});
