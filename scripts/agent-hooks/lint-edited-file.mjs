// Claude Code PostToolUse hook: 코드 파일을 고친 직후 oxlint(aido 관례 포함)와 oxfmt로 검사한다.
// 위반이거나 시간을 넘기면 stderr에 내고 exit 2로 Claude에게 되돌린다. 대상이 아니거나 통과면 exit 0이다.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

const repositoryRoot = resolve(import.meta.dirname, '../..');
const TARGET = /^(?:apps|packages|tooling|scripts|turbo)\/.+\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

function readFilePath() {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const filePath = input?.tool_input?.file_path;
    return typeof filePath === 'string' ? filePath : null;
  } catch {
    return null;
  }
}

const TIMEOUT_MS = 3000;

function run(command, commandArguments) {
  const result = spawnSync(command, commandArguments, {
    cwd: repositoryRoot,
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
  });
  const isTimedOut = result.error?.code === 'ETIMEDOUT';
  return {
    isTimedOut,
    // node_modules가 없는 새 worktree처럼 실행하지 못한 경우는 고친 파일 탓이 아니라 통과로 본다
    ok: result.status === 0 || (result.error != null && !isTimedOut),
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim(),
  };
}

const filePath = readFilePath();
if (filePath == null) {
  process.exit(0);
}

const absolute = isAbsolute(filePath) ? filePath : resolve(repositoryRoot, filePath);
const relativePath = relative(repositoryRoot, absolute).split(sep).join('/');
if (!TARGET.test(relativePath) || !existsSync(absolute)) {
  process.exit(0);
}

// 설정이 무시하는 파일(생성 타입·템플릿)은 검사할 것이 없어도 실패가 아니다
const checks = [
  ['oxlint', ['--no-error-on-unmatched-pattern', relativePath]],
  ['oxfmt', ['--check', '--no-error-on-unmatched-pattern', relativePath]],
];
for (const [command, commandArguments] of checks) {
  const result = run(join(repositoryRoot, 'node_modules/.bin', command), commandArguments);
  if (result.isTimedOut) {
    console.error(
      `${command}가 ${TIMEOUT_MS / 1000}초 안에 끝나지 않았다. pnpm exec ${command} ${commandArguments.join(' ')}로 직접 확인한다.`,
    );
    process.exit(2);
  }
  if (!result.ok) {
    console.error(`${relativePath} ${command} 검사 실패. 고친 뒤 다시 저장한다.\n${result.output}`);
    process.exit(2);
  }
}
