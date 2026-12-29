import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const workflow = readFileSync(
  new URL('../../.github/workflows/deploy.yml', import.meta.url),
  'utf8',
);
const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const repository = 'Aiddoo/Aido-platform';
const sha = 'a'.repeat(40);
const build = {
  path: '.github/workflows/ci.yml',
  event: 'push',
  head_repository: { full_name: repository },
  head_branch: 'main',
  head_sha: sha,
  conclusion: 'success',
  id: 123,
  run_attempt: 2,
};
const invocation = `https://github.com/${repository}/actions/runs/123/attempts/2`;

// checkout 없이 실행하는 workflow의 실제 script와 run 블록을 같은 입력으로 재생한다.
function stepScript(id, field, source = workflow) {
  const step = source.split(`        id: ${id}\n`)[1].split(/\n      \S/)[0];
  const script = step.split(`${field}: |\n`)[1];
  const indent = script.match(/^ +/)[0].length;
  return script
    .split('\n')
    .map((line) => line.slice(indent))
    .join('\n');
}

async function selectBuild(
  runs,
  { automatic = false, requested = '', force = false, deployments = [], deploymentId = '' } = {},
) {
  const outputs = {};
  const paginate = async (_, { run_id, attempt_number }) => {
    if (run_id !== build.id || attempt_number !== build.run_attempt) {
      return [];
    }
    return [{ name: 'Build & Push Image', conclusion: 'success' }];
  };
  paginate.iterator = () => runs.map((run) => ({ data: [run] }));
  await runInNewContext(`(async () => {${stepScript('build', 'script')}})()`, {
    context: {
      eventName: automatic ? 'workflow_run' : 'workflow_dispatch',
      payload: { workflow_run: runs[0], inputs: { force: String(force) } },
      repo: { owner: 'Aiddoo', repo: 'Aido-platform' },
    },
    process: {
      env: {
        INPUT_SHA: requested,
        DEPLOYMENT_ID: deploymentId,
        GITHUB_SERVER_URL: 'https://github.com',
        GITHUB_REPOSITORY: repository,
      },
    },
    github: {
      paginate,
      rest: {
        repos: {
          getDeployment: async ({ deployment_id }) => {
            const deployment = deployments.find((candidate) => candidate.id === deployment_id);
            assert.ok(deployment);
            return { data: deployment };
          },
          listDeployments: async ({ sha }) => ({
            data: deployments.filter((release) => release.sha === sha),
          }),
        },
        actions: {
          getWorkflowRunAttempt: async ({ run_id, attempt_number }) => ({
            data: runs.find((run) => run.id === run_id && run.run_attempt === attempt_number),
          }),
        },
      },
    },
    core: {
      setOutput: (key, value) => {
        outputs[key] = value;
      },
      summary: { addRaw: () => ({ write: async () => {} }) },
    },
  });
  return outputs;
}

test('수동 SHA, 자동 배포와 최신 이미지 검색은 성공한 main 빌드 시도 한 건을 선택한다', async () => {
  // Given
  const skipped = { ...build, id: 124 };
  const runs = [skipped, build];

  // When
  const manual = await selectBuild(runs, { requested: sha });
  const latest = await selectBuild(runs);
  const automatic = await selectBuild([build], { automatic: true });
  const noImages = await selectBuild(runs, { automatic: true });

  // Then
  assert.deepEqual(manual, { sha, invocation, run_id: '123', attempt: '2' });
  assert.deepEqual(latest, manual);
  assert.deepEqual(automatic, manual);
  assert.deepEqual(noImages, {});
});

test('강제 롤백은 SHA를 비운 채 최신 이미지로 대체할 수 없다', async () => {
  // When
  const selection = selectBuild([build], { force: true });

  // Then
  await assert.rejects(selection);
});

test('수동 SHA도 fork, 다른 브랜치·workflow·시도, 실패한 빌드 또는 다른 커밋은 거절한다', async () => {
  // Given
  const mismatches = [
    { head_repository: { full_name: 'fork/Aido-platform' } },
    { head_branch: 'other' },
    { path: '.github/workflows/other.yml' },
    { event: 'pull_request' },
    { conclusion: 'failure' },
    { run_attempt: 1 },
    { head_sha: 'b'.repeat(40) },
  ];

  // When
  const selections = mismatches.map((change) =>
    selectBuild([{ ...build, ...change }], { requested: sha }),
  );

  // Then
  await Promise.all(selections.map((selection) => assert.rejects(selection)));
});

const apiDigest = 'sha256:' + '1'.repeat(64);
const migrateDigest = 'sha256:' + '2'.repeat(64);

function verifyImages(
  t,
  { run = invocation, name, digest, reject = '', release, legacy = false } = {},
) {
  const root = mkdtempSync(join(tmpdir(), 'aido-attest-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = (path) => join(root, path);
  copyFileSync(new URL('fixtures/verify-command.sh', import.meta.url), file('command'));
  chmodSync(file('command'), 0o700);
  symlinkSync(file('command'), file('docker'));
  symlinkSync(file('command'), file('gh'));
  writeFileSync(file('outputs'), '');
  for (const [image, manifest] of [
    ['api', apiDigest],
    ['migrate', migrateDigest],
  ]) {
    const subject = {
      name: `ghcr.io/aiddoo/aido-platform-${image}`,
      digest: { sha256: manifest.slice('sha256:'.length) },
    };
    if (image === 'migrate') {
      subject.name = name ?? subject.name;
      subject.digest.sha256 = digest ?? subject.digest.sha256;
    }
    const verificationResult = {
      signature: { certificate: { runInvocationURI: image === 'api' ? invocation : run } },
      statement: { subject: [subject] },
    };
    writeFileSync(file(`${image}-digest`), manifest);
    writeFileSync(file(`${image}-verification`), JSON.stringify([{ verificationResult }]));
  }
  const result = spawnSync('bash', ['-c', stepScript('images', 'run')], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: root + ':' + process.env.PATH,
      DEPLOY_SHA: sha,
      GITHUB_REPOSITORY: repository,
      CI_INVOCATION: invocation,
      RUN_TAG: 'ci-123-2',
      EXPECTED_TAG: legacy ? sha : 'ci-123-2',
      SAVED_API: release?.api_digest ?? '',
      SAVED_MIGRATE: release?.migrate_digest ?? '',
      GITHUB_OUTPUT: file('outputs'),
      REJECT_SIGNATURE: reject,
    },
  });
  return {
    result,
    outputs: readFileSync(file('outputs'), 'utf8'),
    resolvedTags: ['api', 'migrate'].filter((image) => existsSync(file(image + '-resolved'))),
  };
}

test('각 태그를 한 번만 조회하고 두 digest의 출처가 모두 맞을 때만 SSH 입력을 만든다', (t) => {
  // When
  const { result, outputs, resolvedTags } = verifyImages(t);

  // Then
  assert.deepEqual(resolvedTags, ['api', 'migrate']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(outputs, `api_digest=${apiDigest}\nmigrate_digest=${migrateDigest}\n`);
});

for (const [reason, input] of [
  ['다른 CI 실행', { run: invocation.replace('123', '124') }],
  ['같은 CI의 다른 시도', { run: invocation.replace('/attempts/2', '/attempts/1') }],
  ['다른 저장소', { name: 'ghcr.io/other/migrate' }],
  ['다른 digest', { digest: '0'.repeat(64) }],
  ['서명 거부', { reject: 'migrate' }],
]) {
  test(`migrate 출처가 ${reason}이면 API digest도 넘기지 않는다`, (t) => {
    // When
    const { result, outputs } = verifyImages(t, input);

    // Then
    assert.notEqual(result.status, 0);
    assert.equal(outputs, '');
  });
}

const previousRelease = {
  id: 7,
  task: 'deploy:api',
  environment: 'Production',
  sha,
  creator: { login: 'github-actions[bot]' },
  payload: { run_id: build.id, attempt: build.run_attempt, api: apiDigest, migrate: migrateDigest },
};

test('같은 SHA를 다시 빌드해도 수동 복구는 정상 배포 당시의 두 digest와 CI 시도만 검증한다', async (t) => {
  // Given
  const rebuilt = { ...build, run_attempt: build.run_attempt + 1 };
  const deployments = [
    { ...previousRelease, id: 8, payload: { ...previousRelease.payload, attempt: 3 } },
    previousRelease,
  ];

  // When
  const release = await selectBuild([rebuilt, build], {
    requested: sha,
    force: true,
    deployments,
    deploymentId: '7',
  });
  const { result, outputs, resolvedTags } = verifyImages(t, { release });

  // Then
  assert.equal(release.invocation, invocation);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(resolvedTags, []);
  assert.equal(outputs, `api_digest=${apiDigest}\nmigrate_digest=${migrateDigest}\n`);
});

test('실행 태그를 도입하기 전 이미지는 SHA로 찾고 이전 빌드의 서명까지 대조한다', (t) => {
  // Given
  const legacy = { legacy: true };

  // When
  const { result, outputs } = verifyImages(t, legacy);

  // Then
  assert.equal(result.status, 0, result.stderr);
  assert.equal(outputs, 'api_digest=' + apiDigest + '\nmigrate_digest=' + migrateDigest + '\n');
});

test('배포 ID의 SHA가 입력과 다르면 태그 조회 전에 중단한다', async () => {
  // Given
  const deployments = [{ ...previousRelease, sha: 'b'.repeat(40) }];

  // When
  const selection = selectBuild([build], { requested: sha, deploymentId: '7', deployments });

  // Then
  await assert.rejects(selection, /배포 기록/);
});

test('정상 배포 기록이 손상되면 같은 SHA의 새 태그로 대체하지 않는다', async () => {
  // Given
  const payload = { ...previousRelease.payload, migrate: '' };
  const deployments = [{ ...previousRelease, payload }];

  // When
  const selection = selectBuild([build], { requested: sha, deployments });

  // Then
  await assert.rejects(selection, /배포 기록/);
});

test('배포 기록에는 실행 중인 workflow의 SHA와 구별해서 실제 두 이미지의 출처를 남긴다', async () => {
  // Given
  const recorded = [];
  const statuses = [];
  const repositories = {
    createDeployment: async (request) => {
      recorded.push(structuredClone(request));
      return { data: { id: 98 } };
    },
    createDeploymentStatus: async (status) => statuses.push(structuredClone(status)),
  };

  // When
  await runInNewContext(`(async () => {${stepScript('release', 'script')}})()`, {
    github: { rest: { repos: repositories } },
    core: { info() {} },
    context: { repo: { owner: 'Aiddoo', repo: 'Aido-platform' }, runId: 99 },
    process: {
      env: {
        GITHUB_SERVER_URL: 'https://github.com',
        GITHUB_REPOSITORY: repository,
        DEPLOY_SHA: sha,
        RUN_ID: String(build.id),
        ATTEMPT: String(build.run_attempt),
        API_DIGEST: apiDigest,
        MIGRATE_DIGEST: migrateDigest,
      },
    },
  });

  // Then
  assert.equal(recorded[0].ref, sha);
  assert.deepEqual(recorded[0].payload, previousRelease.payload);
  assert.equal(statuses[0].deployment_id, 98);
  assert.equal(statuses[0].state, 'success');
});

test('같은 SHA의 두 정상 이미지 쌍은 이후 배포가 실패해도 10개 안에 보존한다', async () => {
  // Given
  const digestOf = (id) => 'sha256:' + String(id).padStart(64, '0');
  const versions = Array.from({ length: 15 }, (_, id) => ({
    id,
    name: digestOf(id),
    updated_at: new Date(Date.UTC(2026, 0, id + 1)).toISOString(),
  }));
  const released = (id) => ({
    ...previousRelease,
    sha,
    payload: { ...previousRelease.payload, api: digestOf(id), migrate: digestOf(id) },
  });
  const removed = [];
  const paginate = async () => versions;
  paginate.iterator = () => [
    { data: [released(2), released(2)] },
    { data: [released(1), released(0)] },
  ];
  const packages = {
    deletePackageVersionForOrg: async ({ package_name, package_version_id }) =>
      removed.push([package_name, package_version_id]),
  };

  // When
  await runInNewContext(`(async () => {${stepScript('prune', 'script', ci)}})()`, {
    context: { repo: { owner: 'Aiddoo', repo: 'Aido-platform' } },
    github: { paginate, rest: { packages, repos: {} } },
    core: { info() {} },
    process: { env: { API_DIGEST: digestOf(14), MIGRATE_DIGEST: digestOf(14) } },
  });

  // Then
  for (const image of ['api', 'migrate']) {
    const deleted = removed
      .filter(([name]) => name === 'aido-platform-' + image)
      .map(([, id]) => id);
    assert.deepEqual(
      deleted.toSorted((a, b) => a - b),
      [0, 3, 4, 5, 6],
    );
  }
});

function publishImages(
  t,
  {
    bakedMigrateDigest = migrateDigest,
    remoteMigrateDigest = migrateDigest,
    remoteApiShaDigest = apiDigest,
  } = {},
) {
  const root = mkdtempSync(join(tmpdir(), 'aido-publish-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = (name) => join(root, name);
  copyFileSync(new URL('fixtures/publish-command.sh', import.meta.url), file('docker'));
  chmodSync(file('docker'), 0o700);
  writeFileSync(file('api-run-digest'), apiDigest);
  writeFileSync(file('migrate-run-digest'), remoteMigrateDigest);
  writeFileSync(file('api-sha-digest'), remoteApiShaDigest);
  writeFileSync(file('migrate-sha-digest'), migrateDigest);

  const result = spawnSync('bash', ['-c', stepScript('push', 'run', ci)], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: root + ':' + process.env.PATH,
      IMAGE_TAG: sha,
      GITHUB_RUN_ID: '123',
      GITHUB_RUN_ATTEMPT: '2',
      API_DIGEST: apiDigest,
      MIGRATE_DIGEST: bakedMigrateDigest,
      GITHUB_OUTPUT: file('outputs'),
    },
  });
  return {
    status: result.status,
    stderr: result.stderr,
    pushed: existsSync(file('api-pushed')),
    tags: existsSync(file('sha-tags')) ? readFileSync(file('sha-tags'), 'utf8') : '',
    outputs: existsSync(file('outputs')) ? readFileSync(file('outputs'), 'utf8') : '',
  };
}

test('Bake가 내보낸 두 manifest와 실행·커밋 태그가 모두 일치해야 서명할 digest를 전달한다', (t) => {
  // Given
  const targets = ['api', 'migrate'];

  // When
  const result = publishImages(t);

  // Then
  for (const target of targets) {
    const source = `fromJSON(steps.bake.outputs.metadata).${target}['containerimage.digest']`;
    const binding = `${target.toUpperCase()}_DIGEST: \${{ ${source} }}`;
    assert.ok(ci.includes(binding), `${target}의 Bake manifest 입력이 누락됐다`);
  }
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.tags, 'api\nmigrate\n');
  assert.equal(
    result.outputs,
    'api_digest=' + apiDigest + '\nmigrate_digest=' + migrateDigest + '\n',
  );
});

test('migration manifest가 없으면 API도 레지스트리에 올리지 않는다', (t) => {
  // Given
  const metadata = { bakedMigrateDigest: '' };

  // When
  const result = publishImages(t, metadata);

  // Then
  assert.equal(result.status, 1);
  assert.equal(result.pushed, false);
  assert.equal(result.tags, '');
  assert.equal(result.outputs, '');
});

test('migration 실행 태그가 다른 이미지를 가리키면 두 SHA 태그를 모두 보존한다', (t) => {
  // Given
  const registry = { remoteMigrateDigest: apiDigest };

  // When
  const result = publishImages(t, registry);

  // Then
  assert.equal(result.status, 1);
  assert.equal(result.pushed, true);
  assert.equal(result.tags, '');
  assert.equal(result.outputs, '');
});

test('실행 태그가 일치해도 공개한 SHA 태그가 다른 이미지를 가리키면 서명을 막는다', (t) => {
  // Given
  const registry = { remoteApiShaDigest: migrateDigest };

  // When
  const result = publishImages(t, registry);

  // Then
  assert.equal(result.status, 1);
  assert.equal(result.tags, 'api\n');
  assert.equal(result.outputs, '');
});
