import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  dependencyScope,
  touchesDocumentation,
  touchesGenerator,
  verificationScope,
} from './dependency-scope.mjs';

const none = { api: false, mobile: false, shared: false };
const all = { api: true, mobile: true, shared: true };
test('documentation never provisions the API test/build runners', () => {
  assert.deepEqual(
    dependencyScope(['README.md', 'apps/api/docs/deployment.md', 'docs/api.png']),
    none,
  );
});
test('mobile and API have independent scopes', () => {
  assert.deepEqual(dependencyScope(['apps/mobile/src/app.tsx']), { ...none, mobile: true });
  assert.deepEqual(dependencyScope(['apps/api/src/main.ts']), { ...none, api: true });
});
test('an app version bump with its release notes leaves the API image alone', () => {
  assert.deepEqual(
    dependencyScope(['apps/mobile/package.json', 'docs/releases/1.15.4/README.md']),
    { ...none, mobile: true },
  );
});
test('shared code, lock/root inputs, unknown paths and unavailable diff fail open', () => {
  for (const paths of [
    ['packages/api/src/todo.ts'],
    ['packages/api/src/contracts/todo/todo.response.ts'],
    ['pnpm-lock.yaml'],
    ['tooling/vitest/base.ts'],
    ['new-workspace/file.ts'],
    null,
  ]) {
    assert.deepEqual(dependencyScope(paths), all);
  }
});
test('cumulative stack diff includes the API ancestor even for a mobile tip', () => {
  assert.deepEqual(dependencyScope(['apps/api/src/todo.ts', 'apps/mobile/src/todo.tsx']), {
    ...none,
    api: true,
    mobile: true,
  });
});
test('image and deploy definitions outside the packages belong to the API scope', () => {
  for (const path of [
    'docker-bake.hcl',
    '.dockerignore',
    'docker-compose.prod.yml',
    'scripts/deploy.sh',
    'scripts/ops/nginx/api.aido.kr.conf',
  ]) {
    assert.deepEqual(dependencyScope([path]), { ...none, api: true });
  }
});
test('documentation in the diff asks for the docs check; an unavailable diff leaves it to verify', () => {
  assert.equal(touchesDocumentation(['apps/mobile/docs/architecture/data.md']), true);
  assert.equal(touchesDocumentation(['docs/api.png', 'apps/api/src/main.ts']), true);
  assert.equal(touchesDocumentation(['apps/api/src/main.ts']), false);
  assert.equal(touchesDocumentation([]), false);
  assert.equal(touchesDocumentation(null), false);
});

test('생성기 코드나 템플릿이 바뀌었거나 기준을 모르면 새 slice의 DB 계약까지 검사한다', () => {
  // Given
  const changes = [
    ['turbo/generators/templates/api-slice/domain/id.vo.ts.hbs'],
    ['turbo/generators/config.ts'],
    ['README.md', 'turbo/generators/smoke.mjs'],
    ['turbo/generators/README.md'],
    ['apps/api/src/main.ts'],
    [],
    null,
  ];

  // When
  const results = changes.map(touchesGenerator);

  // Then
  assert.deepEqual(results, [true, true, true, false, false, false, true]);
});

describe('verificationScope', () => {
  const docs = ['README.md'];
  const api = ['apps/api/src/main.ts'];
  const mobile = ['apps/mobile/src/app.tsx'];
  const shared = ['packages/api/src/contracts/todo/todo.response.ts'];
  const alerts = ['apps/api/docs/alerts.md'];
  const noChecks = {
    ...none,
    verify: false,
    publish: false,
    docs: false,
    alerts: false,
    generator: false,
    ci: false,
  };

  for (const { title, changes, unpublished, expected } of [
    {
      title: '모바일 push가 성공한 뒤 문서만 바뀌면 모바일을 다시 검사하지 않는다',
      changes: docs,
      unpublished: [...mobile, ...docs],
      expected: { docs: true },
    },
    {
      title: '미발행 API와 이미 검증한 앱 변경이 누적되면 API만 다시 검사한다',
      changes: docs,
      unpublished: [...api, ...mobile, ...docs],
      expected: { docs: true, verify: true, api: true, publish: true },
    },
    {
      title: '일반 변경의 앱과 아직 발행하지 못한 배포 스크립트를 함께 검증한다',
      changes: mobile,
      unpublished: ['scripts/deploy.sh', ...mobile],
      expected: { verify: true, api: true, mobile: true, publish: true },
    },
    {
      title: '공유 계약을 발행한 상태로 되돌리면 양쪽을 검사하고 재발행은 건너뛴다',
      changes: shared,
      unpublished: [],
      expected: { ...all, verify: true },
    },
    {
      title: '미발행 공유 계약도 서버와 앱이 모두 검사한다',
      changes: docs,
      unpublished: [...shared, ...docs],
      expected: { ...all, verify: true, docs: true, publish: true },
    },
    {
      title: '경보 문서만 바뀌면 이미지 발행 없이 문서와 카탈로그만 확인한다',
      changes: alerts,
      unpublished: alerts,
      expected: { docs: true, alerts: true },
    },
    {
      title: '경보 문서와 앱이 바뀌면 앱 검사와 카탈로그 검사를 함께 실행한다',
      changes: [...alerts, ...mobile],
      unpublished: [],
      expected: { docs: true, alerts: true, verify: true, mobile: true },
    },
    {
      title: '서버 단위 테스트가 경보 문서를 검사하면 카탈로그 검사를 반복하지 않는다',
      changes: alerts,
      unpublished: [...api, ...alerts],
      expected: { docs: true, verify: true, api: true, publish: true },
    },
    {
      title: '검증 기준만 사라지면 전체를 검사하고 발행은 남은 기준을 따른다',
      changes: null,
      unpublished: docs,
      expected: { ...all, verify: true, generator: true, ci: true },
    },
    {
      title: '발행 기준을 잃으면 전체를 검사하고 발행한다',
      changes: docs,
      unpublished: null,
      expected: { ...all, verify: true, generator: true, ci: true, docs: true, publish: true },
    },
    {
      title: '이전 실행에서 발행하지 못한 생성기 변경도 검증한다',
      changes: docs,
      unpublished: ['turbo/generators/config.ts'],
      expected: { ...all, verify: true, generator: true, docs: true, publish: true },
    },
  ]) {
    test(title, () => {
      // When
      const result = verificationScope(changes, unpublished);

      // Then
      assert.deepEqual(result, { ...noChecks, ...expected });
    });
  }

  test('CI 스크립트와 workflow를 바꾸면 scope에서 정책 테스트를 실행한다', () => {
    // Given
    const paths = [
      'scripts/ci/dependency-scope.mjs',
      'scripts/ci/push-bases.test.mjs',
      '.github/workflows/ci.yml',
      '.github/actions/setup/action.yml',
    ];

    // When
    const results = paths.map((path) => verificationScope([path], []).ci);

    // Then
    assert.deepEqual(results, [true, true, true, true]);
  });
});
