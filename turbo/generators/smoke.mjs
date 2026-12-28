import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const directory = mkdtempSync(join(tmpdir(), 'aido-generator-'));
const work = join(directory, 'repo');
const run = ([command, ...commandArguments], cwd = work) =>
  execFileSync(command, commandArguments, { cwd, stdio: 'inherit' });

run(['git', 'worktree', 'add', '--detach', work, 'HEAD'], root);
try {
  // 훅 설치·패키지 빌드 postinstall을 건너뛰고 아래에서 계약만 빌드한다.
  run([
    'pnpm',
    'install',
    '--frozen-lockfile',
    '--prefer-offline',
    '--ignore-scripts',
    '--filter=@aido/server...',
    '--filter=@aido/monorepo',
  ]);
  run([
    'pnpm',
    'exec',
    'turbo',
    'gen',
    'api-slice',
    '--args',
    'notes',
    'drafts',
    'draft',
    'serial',
  ]);
  run(['pnpm', 'exec', 'turbo', 'gen', 'api-slice', '--args', 'notes', 'pins', 'pin', 'cuid']);
  run(['pnpm', '--filter', '@aido/api', 'build']);
  const generated = execFileSync(
    'git',
    ['ls-files', '--modified', '--others', '--exclude-standard', '-z', '--', '*.ts'],
    { cwd: work, encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean);
  run(['pnpm', 'exec', 'oxfmt', '--check', ...generated]);
  run(['pnpm', 'exec', 'oxlint', 'apps/api', 'packages/api']);
  run(['pnpm', 'exec', 'ls-lint']);
  run(['pnpm', '--filter', '@aido/server', 'typecheck']);
  run(['pnpm', '--filter', '@aido/server', 'lint:deps']);
  // 격리된 worktree의 migration만 테스트 DB 초기화가 읽는다.
  run(['pnpm', '--filter', '@aido/server', 'db:generate', '--name=generator_smoke']);
  run([
    'pnpm',
    '--filter',
    '@aido/server',
    'exec',
    'vitest',
    'run',
    '--project',
    'unit',
    '--project',
    'integration',
    'src/modules/notes/drafts',
    'src/modules/notes/pins',
    'test/integration/notes/drafts',
    'test/integration/notes/pins',
  ]);
} finally {
  run(['git', 'worktree', 'remove', '--force', work], root);
  rmSync(directory, { recursive: true, force: true });
}
