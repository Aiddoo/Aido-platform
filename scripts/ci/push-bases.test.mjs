import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';

import { resolveScope } from './dependency-scope.mjs';
import { resolvePushBases } from './push-bases.mjs';

function createHistory(t) {
  const root = mkdtempSync(join(tmpdir(), 'aido-ci-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // pre-commit이 넘긴 GIT_INDEX_FILE로 작업 중인 저장소를 바꾸지 않는다.
  const git = (...parameters) =>
    execFileSync('git', parameters, {
      cwd: root,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' },
    }).trim();
  git('init', '--quiet');
  git('config', 'user.name', 'CI');
  git('config', 'user.email', 'ci@example.invalid');
  const commit = (files) => {
    for (const [path, contents] of Object.entries(files)) {
      const file = join(root, path);
      if (contents == null) {
        rmSync(file);
      } else {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, contents);
      }
    }
    git('add', '--all');
    git('commit', '--quiet', '-m', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  return { root, commit };
}

function run(number, sha, overrides = {}) {
  return {
    id: number,
    run_number: number,
    head_repository: { full_name: 'owner/project' },
    head_branch: 'main',
    head_sha: sha,
    event: 'push',
    conclusion: 'success',
    ...overrides,
  };
}

function actionsHistory(sha, runs, published) {
  const actions = {
    listWorkflowRuns: async () => ({ data: { workflow_runs: runs } }),
    listJobsForWorkflowRun: async ({ run_id: runId }) => [
      { name: 'Lint, Test & Build', conclusion: 'success' },
      { name: 'Build & Push Image', conclusion: published.includes(runId) ? 'success' : 'skipped' },
    ],
  };
  return {
    context: { repo: { owner: 'owner', repo: 'project' }, runNumber: 10, sha },
    github: { rest: { actions }, paginate: (list, options) => list(options) },
  };
}

describe('resolvePushBases', () => {
  test('취소·실패·다른 출처·재실행 이후의 커밋을 건너뛰고 성공한 push와 발행을 구분한다', async (t) => {
    // Given
    const { root, commit } = createHistory(t);
    const published = commit({ 'apps/api/src/main.ts': 'server' });
    const verified = commit({ 'apps/mobile/src/app.tsx': 'app' });
    const skipped = commit({ 'packages/api/src/todo.ts': 'contract' });
    const head = commit({ 'README.md': 'docs' });
    const future = commit({ 'README.md': 'later' });
    const history = actionsHistory(
      head,
      [
        run(2, published),
        run(11, skipped),
        run(10, head),
        run(9, future),
        run(8, skipped, { conclusion: 'cancelled' }),
        run(7, skipped, { conclusion: 'failure' }),
        run(6, skipped, { event: 'pull_request' }),
        run(5, skipped, { head_repository: { full_name: 'fork/project' } }),
        run(4, skipped, { head_branch: 'other' }),
        run(3, verified),
      ],
      [11, 10, 9, 8, 7, 6, 5, 4, 2],
    );

    // When
    const bases = await resolvePushBases(history, root);
    const scope = resolveScope(
      { event: 'push', base: bases.verified, published: bases.published, head },
      root,
    );

    // Then
    assert.deepEqual(bases, { verified, published });
    assert.equal(scope.publish, true);
    assert.equal(scope.api, true);
    assert.equal(scope.mobile, true);
    assert.equal(scope.shared, true);
    assert.equal(scope.contractsOnly, false);
  });

  test('main의 수동 발행은 이미지 비교 기준으로만 사용한다', async (t) => {
    // Given
    const { root, commit } = createHistory(t);
    const verified = commit({ 'README.md': 'start' });
    const published = commit({ 'apps/api/src/main.ts': 'api' });
    const head = commit({ 'README.md': 'docs' });
    const history = actionsHistory(
      head,
      [run(9, published, { event: 'workflow_dispatch' }), run(8, verified)],
      [9],
    );

    // When
    const bases = await resolvePushBases(history, root);

    // Then
    assert.deepEqual(bases, { verified, published });
  });

  test('이전 성공 기록이 없으면 CI 명령이 전체 검증과 발행 대상임을 출력한다', async (t) => {
    // Given
    const { root, commit } = createHistory(t);
    const head = commit({ 'README.md': 'initial' });
    const bases = await resolvePushBases(actionsHistory(head, [], []), root);

    // When
    const output = execFileSync(
      process.execPath,
      [join(import.meta.dirname, 'dependency-scope.mjs')],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          GITHUB_EVENT_NAME: 'push',
          GITHUB_SHA: head,
          BASE_SHA: bases.verified,
          PUBLISHED_SHA: bases.published,
        },
      },
    );

    // Then
    const values = Object.fromEntries(
      output
        .trim()
        .split('\n')
        .map((line) => line.split('=')),
    );
    assert.equal(values.verify, 'true');
    assert.equal(values.api, 'true');
    assert.equal(values.mobile, 'true');
    assert.equal(values.publish, 'true');
    assert.equal(values.ci, 'true');
    assert.equal(values.contractsOnly, 'false');
  });
});

describe('resolveScope', () => {
  test('서비스 경계를 넘는 이동은 삭제와 추가로 보고 계약 삭제는 양쪽을 검사한다', (t) => {
    // Given
    const { root, commit } = createHistory(t);
    const base = commit({ 'apps/api/src/item.ts': 'item', 'packages/api/src/item.ts': 'shared' });
    const moved = commit({ 'apps/api/src/item.ts': null, 'apps/mobile/src/item.ts': 'item' });
    const removed = commit({ 'packages/api/src/item.ts': null });

    // When
    const move = resolveScope({ event: 'pull_request', base, head: moved }, root);
    const contracts = resolveScope({ event: 'pull_request', base: moved, head: removed }, root);
    const deletion = resolveScope(
      { event: 'push', base: moved, published: moved, head: removed },
      root,
    );

    // Then
    assert.equal(move.api, true);
    assert.equal(move.mobile, true);
    assert.equal(move.shared, false);
    assert.equal(move.contractsOnly, false);
    assert.equal(move.publish, false);
    assert.equal(contracts.contractsOnly, true);
    assert.equal(contracts.api, true);
    assert.equal(contracts.mobile, true);
    assert.equal(deletion.shared, true);
    assert.equal(deletion.api, true);
    assert.equal(deletion.mobile, true);
    assert.equal(deletion.publish, true);
  });

  test('PR의 기준 커밋을 읽지 못하면 모든 패키지를 검사하고 이미지는 발행하지 않는다', (t) => {
    // Given
    const { root, commit } = createHistory(t);
    const base = commit({ 'README.md': 'docs' });
    const head = commit({ 'apps/mobile/src/app.tsx': 'mobile' });

    // When
    const valid = resolveScope({ event: 'pull_request', base, head }, root);
    const missing = resolveScope({ event: 'pull_request', base: 'f'.repeat(40), head }, root);

    // Then
    assert.equal(valid.contractsOnly, false);
    assert.equal(valid.api, false);
    assert.equal(valid.mobile, true);
    assert.equal(missing.contractsOnly, false);
    assert.equal(missing.api, true);
    assert.equal(missing.mobile, true);
    assert.equal(missing.generator, true);
    assert.equal(missing.ci, true);
    assert.equal(missing.publish, false);
  });
});
