import { execFileSync, spawnSync } from 'node:child_process';

function isDocumentation(path) {
  return (
    /\.(md|mdx)$/.test(path) ||
    path.startsWith('docs/') ||
    path.startsWith('.github/ISSUE_TEMPLATE/')
  );
}

export function dependencyScope(paths) {
  const scope = { api: false, mobile: false, shared: false };
  if (paths == null) {
    return { api: true, mobile: true, shared: true };
  }
  for (const path of paths) {
    if (isDocumentation(path)) {
      continue;
    }
    if (
      path.startsWith('apps/api/') ||
      path.startsWith('tooling/database-migrate/') ||
      path === '.dockerignore' ||
      path === 'docker-bake.hcl' ||
      path === 'docker-compose.prod.yml' ||
      path.startsWith('scripts/deploy') ||
      path.startsWith('scripts/ops/')
    ) {
      scope.api = true;
    } else if (path.startsWith('apps/mobile/')) {
      scope.mobile = true;
    } else if (path.startsWith('packages/api/')) {
      scope.api = true;
      scope.mobile = true;
      scope.shared = true;
    } else {
      return { api: true, mobile: true, shared: true };
    }
  }
  return scope;
}

export function touchesDocumentation(paths) {
  return paths != null && paths.some(isDocumentation);
}

export function touchesGenerator(paths) {
  return (
    paths == null ||
    paths.some((path) => path.startsWith('turbo/generators/') && !isDocumentation(path))
  );
}

function touchesCi(paths) {
  return (
    paths == null ||
    paths.some(
      (path) =>
        path.startsWith('scripts/ci/') ||
        path === '.github/workflows/ci.yml' ||
        path === '.github/actions/setup/action.yml',
    )
  );
}

export function verificationScope(changes, unpublished) {
  const general = dependencyScope(changes);
  const pending = dependencyScope(unpublished);
  const api = general.api || pending.api;
  // 이미지에 포함되지 않는 모바일 단독 변경은 직전 성공한 push에서 이미 검증했다.
  const mobile = general.mobile || pending.shared;
  return {
    api,
    mobile,
    shared: general.shared || pending.shared,
    verify: api || mobile,
    publish: pending.api,
    docs: touchesDocumentation(changes),
    alerts: !api && changes?.includes('apps/api/docs/alerts.md') === true,
    generator: touchesGenerator(changes) || touchesGenerator(unpublished),
    ci: touchesCi(changes) || touchesCi(unpublished),
  };
}

export function isStrictAncestor(base, head, cwd) {
  const commit = /^[0-9a-f]{40}$/;
  if (!commit.test(base) || !commit.test(head) || base === head || /^0+$/.test(base)) {
    return false;
  }
  return spawnSync('git', ['merge-base', '--is-ancestor', base, head], { cwd }).status === 0;
}

function changedPaths(base, head, cwd) {
  if (!isStrictAncestor(base, head, cwd)) {
    process.stderr.write('::warning::비교할 조상 커밋이 없어 전체 범위로 검증한다\n');
    return null;
  }
  try {
    const parameters = ['diff', '--no-renames', '--name-only', '-z', base, head, '--'];
    return execFileSync('git', parameters, { cwd, encoding: 'utf8' })
      .split('\0')
      .filter((path) => path !== '');
  } catch {
    process.stderr.write('::warning::변경 파일을 구하지 못해 전체 범위로 검증한다\n');
    return null;
  }
}

export function resolveScope({ event, base, published, head }, cwd) {
  const changes = changedPaths(base, head, cwd);
  if (event === 'pull_request') {
    const contractsOnly =
      changes != null &&
      changes.length > 0 &&
      changes.every((path) => path.startsWith('packages/api/'));
    return { ...verificationScope(changes, []), contractsOnly };
  }
  const unpublished = published === base ? changes : changedPaths(published, head, cwd);
  return { ...verificationScope(changes, unpublished), contractsOnly: false };
}

if (import.meta.main) {
  const scope = resolveScope({
    event: process.env.GITHUB_EVENT_NAME,
    base: process.env.BASE_SHA,
    published: process.env.PUBLISHED_SHA,
    head: process.env.GITHUB_SHA,
  });
  process.stdout.write(
    `${Object.entries(scope)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n')}\n`,
  );
}
