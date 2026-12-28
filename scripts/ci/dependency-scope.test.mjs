import assert from 'node:assert/strict';
import test from 'node:test';

import { dependencyScope, touchesDocumentation, touchesGenerator } from './dependency-scope.mjs';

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
