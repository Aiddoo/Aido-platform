// 문서 검사: 깨진 상대 링크·앵커(remark-validate-links), 문서와 코드 주석이 적은 없는 저장소 경로, 길이 한도, 에이전트 파일 모양, shared/ui 부품 문서.
// 규칙과 허용 목록은 docs/conventions/docs.md와 docs-check.config.json에 있다.
// 사용: node scripts/docs/docs-check.mjs [--idents]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';

const repositoryRoot = resolve(import.meta.dirname, '../..');

// 외부 문서(heroui 스킬, 스토어 메타데이터)는 이 저장소가 쓰지 않는다.
const EXCLUDED = [
  /^apps\/mobile\/\.agents\//,
  /^apps\/mobile\/store-metadata\//,
  /(^|\/)node_modules\//,
];
// 출시 기록은 그때 상태로 얼려 둔다. 링크·길이·경로를 보지 않는다.
const FROZEN = [/^docs\/releases\//];
const REMARK_CLI = resolve(repositoryRoot, 'node_modules/remark-cli/cli.js');

const PATH_PREFIXES = [
  'apps/',
  'packages/',
  'tooling/',
  'docs/',
  'scripts/',
  '.github/',
  '.claude/',
  '.maestro/',
  'src/',
  'app/',
  'features/',
  'shared/',
  'bootstrap/',
  'core/',
  'test/',
  'drizzle/',
  'plugins/',
];
const PLACEHOLDER = /[{}<>*|$…\s]|\.\.\.|x-y-z|xxx/i;
const CODE_EXTENSIONS = ['', '.ts', '.tsx', '.js'];
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

const SLASH_COMMENT_FILE = /\.[cm]?[jt]sx?$/;
const HASH_COMMENT_FILE = /\.(ya?ml|sh)$/;
// 경로 마디는 보통 글자이거나 `(app)`·`[todoId]`다. 이름 뒤에 붙은 괄호 설명 `x.ts(이유)`는 경로가 아니다.
const COMMENT_PATH =
  /(?<![\w@/.:-])(?:(?:\.[a-z]|[a-z])[\w-]*\/)(?:(?:\([\w,-]+\)|[\w.@+[\]-]+)\/)*(?:\([\w,-]+\)|[\w.@+[\]-]+)?/g;
const GLOB_OR_TEMPLATE = /^[*{<$…]/;

export function documentsOf(files) {
  return files.filter(
    (file) => file.endsWith('.md') && !EXCLUDED.some((pattern) => pattern.test(file)),
  );
}

function isFrozen(doc) {
  return FROZEN.some((pattern) => pattern.test(doc));
}

function unfrozenDocumentsOf(files) {
  return documentsOf(files).filter((doc) => !isFrozen(doc));
}

export function countLines(text) {
  if (text === '') {
    return 0;
  }
  const breaks = text.split('\n').length - 1;
  return text.endsWith('\n') ? breaks : breaks + 1;
}

// 펜스 안의 줄은 빈 줄로 바꿔 줄 번호를 유지한다.
export function stripFences(text) {
  let fence = null;
  return text.split('\n').map((line) => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line);
    if (marker != null) {
      if (fence == null) {
        fence = marker[1][0];
        return '';
      }
      if (marker[1][0] === fence) {
        fence = null;
        return '';
      }
    }
    return fence == null ? line : '';
  });
}

export function extractCodeSpans(line) {
  return [...line.matchAll(/`([^`\n]+)`/g)].map((match) => match[1].trim());
}

// 문법 분석기 없이 줄로 가른다. 줄 처음의 블록 주석과 `//`, 코드 뒤 ` // `만 보고 주석이 아닌 줄은 빈 문자열이다.
export function extractComments(file, text) {
  if (HASH_COMMENT_FILE.test(file)) {
    return text.split('\n').map((line) => /(?:^|\s)#(.*)$/.exec(line)?.[1] ?? '');
  }
  let isInBlock = false;
  return text.split('\n').map((line) => {
    if (isInBlock || /^\s*\{?\/\*/.test(line)) {
      isInBlock = !line.includes('*/');
      return line;
    }
    return /(?:^|\s)\/\/(.*)$/.exec(line)?.[1] ?? '';
  });
}

export function extractCommentPaths(comment) {
  const paths = [];
  for (const match of comment.matchAll(COMMENT_PATH)) {
    const next = comment.slice(match.index + match[0].length);
    const path = GLOB_OR_TEMPLATE.test(next)
      ? match[0].slice(0, match[0].lastIndexOf('/'))
      : match[0].replace(/[./]+$/, '');
    if (PATH_PREFIXES.some((prefix) => path.startsWith(prefix)) && !PLACEHOLDER.test(path)) {
      paths.push(path);
    }
  }
  return paths;
}

export function isPathCandidate(code) {
  if (PLACEHOLDER.test(code) || URL_SCHEME.test(code) || code.startsWith('@')) {
    return false;
  }
  const path = code.replace(/^\.\//, '');
  if (!path.includes('/')) {
    return /^[\w.-]+\.md$/.test(path) && !path.startsWith('.') && !path.startsWith('-');
  }
  return PATH_PREFIXES.some((prefix) => path.startsWith(prefix)) || path.startsWith('../');
}

const APP_ROOTS = ['apps/mobile', 'apps/api', 'packages/api'];

function ownerRoots(doc) {
  const owner = /^(apps\/[^/]+|packages\/[^/]+|tooling\/[^/]+)\//.exec(doc);
  return owner == null ? APP_ROOTS : [owner[1], ...APP_ROOTS.filter((root) => root !== owner[1])];
}

function normalizeCode(code) {
  return code.replace(/^\.\//, '').replace(/(:\d+(-\d+)?|#L\d+(-L\d+)?)$/, '');
}

function isBareName(code) {
  return !normalizeCode(code).includes('/');
}

export function pathCandidates(doc, code) {
  const path = normalizeCode(code).replace(/\/$/, '');
  const docDir = posix.dirname(doc);
  if (path.startsWith('../')) {
    return [posix.normalize(posix.join(docDir, path))];
  }
  if (isBareName(code)) {
    return [path];
  }
  return [
    path,
    posix.normalize(posix.join(docDir, path)),
    ...ownerRoots(doc).flatMap((root) => [`${root}/${path}`, `${root}/src/${path}`]),
  ];
}

export function createTree(files) {
  const fileSet = new Set(files);
  const dirSet = new Set();
  const basenames = new Set();
  const suffixes = new Set();
  for (const file of files) {
    const parts = file.split('/');
    for (let index = 1; index < parts.length - 1; index += 1) {
      suffixes.add(parts.slice(index).join('/'));
    }
    basenames.add(posix.basename(file));
    let dir = posix.dirname(file);
    while (dir !== '.' && !dirSet.has(dir)) {
      dirSet.add(dir);
      const parts = dir.split('/');
      for (let index = 1; index < parts.length - 1; index += 1) {
        suffixes.add(parts.slice(index).join('/'));
      }
      dir = posix.dirname(dir);
    }
  }
  return {
    hasFile: (path) => fileSet.has(path),
    has: (path) => fileSet.has(path) || dirSet.has(path),
    hasBasename: (name) => basenames.has(name),
    hasSuffix: (path) => suffixes.has(path),
    dirs: () => dirSet,
  };
}

// 문서는 앞 문장의 기능 폴더를 생략하고 뒤쪽 경로만 쓰기도 해서 마지막에 경로 끝 일치를 본다.
export function pathExists(tree, doc, code) {
  const candidates = pathCandidates(doc, code);
  if (isBareName(code)) {
    return tree.hasBasename(candidates[0]);
  }
  return candidates.some((candidate) =>
    CODE_EXTENSIONS.some(
      (extension) =>
        tree.has(`${candidate}${extension}`) ||
        (!code.startsWith('../') && tree.hasSuffix(`${candidate}${extension}`)),
    ),
  );
}

function parseFrontmatter(text) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (match == null) {
    return null;
  }
  const fields = new Map();
  for (const line of match[1].split('\n')) {
    const field = /^([\w-]+):\s*(.*)$/.exec(line);
    if (field != null) {
      fields.set(field[1], field[2].trim());
    }
  }
  return fields;
}

function checkAgentFile(doc, text, config, report) {
  const base = posix.basename(doc);
  if (base === 'CLAUDE.md' && text.trim() !== '@AGENTS.md') {
    report(doc, 1, 'agent-files', 'CLAUDE.md는 `@AGENTS.md` 한 줄이다');
  }
  if (/(^|\/)\.claude\/rules\/[^/]+\.md$/.test(doc)) {
    const fields = parseFrontmatter(text);
    if (fields == null || !fields.has('paths')) {
      report(doc, 1, 'agent-files', 'rules 파일은 frontmatter에 `paths:`가 있어야 한다');
    }
    if (countLines(text) > config.ruleLineLimit) {
      report(doc, 1, 'agent-files', `rules 파일은 ${config.ruleLineLimit}줄 이하다`);
    }
  }
  if (base === 'SKILL.md') {
    const skill = /(^|\/)\.(?:agents|claude)\/skills\/([^/]+)\/SKILL\.md$/.exec(doc);
    if (skill == null) {
      report(doc, 1, 'agent-files', 'SKILL.md는 `.agents/skills/<이름>/SKILL.md`에 둔다');
      return;
    }
    const fields = parseFrontmatter(text);
    if (fields == null || fields.get('name') !== skill[2]) {
      report(doc, 1, 'agent-files', `스킬 frontmatter \`name\`은 폴더 이름(${skill[2]})이다`);
    }
    if (fields == null || (fields.get('description') ?? '') === '') {
      report(doc, 1, 'agent-files', '스킬 frontmatter에 `description`이 있어야 한다');
    }
  }
}

// Codex는 `.agents/skills`, Claude Code는 `.claude/skills`만 읽어 정본 옆에 Claude용 링크가 있어야 한다.
function checkSkillLinks(docs, tree, report) {
  for (const doc of docs) {
    const skill = /^(.*\/)?\.agents\/skills\/([^/]+)\/SKILL\.md$/.exec(doc);
    if (skill == null) {
      continue;
    }
    const link = `${skill[1] ?? ''}.claude/skills/${skill[2]}`;
    if (!tree.has(link)) {
      report(doc, 1, 'agent-files', `Claude가 읽도록 \`${link}\` 링크를 둔다`);
    }
  }
}

function checkAgentsSize(docs, read, config, report) {
  const rootSize = Buffer.byteLength(read('AGENTS.md') ?? '');
  for (const doc of docs) {
    if (doc === 'AGENTS.md' || posix.basename(doc) !== 'AGENTS.md') {
      continue;
    }
    const size = rootSize + Buffer.byteLength(read(doc) ?? '');
    if (size > config.agentsBytesLimit) {
      report(
        doc,
        1,
        'agent-files',
        `루트+이 AGENTS.md가 ${size}B다(한도 ${config.agentsBytesLimit}B)`,
      );
    }
  }
}

function checkUiDocs(tree, report) {
  const uiRoot = 'apps/mobile/src/shared/ui';
  for (const dir of tree.dirs()) {
    if (posix.dirname(dir) !== uiRoot) {
      continue;
    }
    const name = posix.basename(dir);
    if (!tree.hasFile(`${dir}/${name}.md`)) {
      report(`${dir}/${name}.md`, 1, 'ui-doc', 'shared/ui 부품마다 같은 이름의 .md를 둔다');
    }
  }
}

function checkCommentPaths({ files, read, tree, isIgnored, report }) {
  for (const file of files) {
    if (
      !(SLASH_COMMENT_FILE.test(file) || HASH_COMMENT_FILE.test(file)) ||
      EXCLUDED.some((pattern) => pattern.test(file))
    ) {
      continue;
    }
    for (const [index, comment] of extractComments(file, read(file) ?? '').entries()) {
      for (const path of extractCommentPaths(comment)) {
        if (!pathExists(tree, file, path) && !isIgnored(pathCandidates(file, path))) {
          report(file, index + 1, 'comment-path', `주석의 없는 경로: ${path}`, path);
        }
      }
    }
  }
}

function lineLimitOf(doc, config) {
  return config.lineLimits?.[doc] ?? config.lineLimit;
}

/**
 * files: 저장소 기준 경로 목록, read(path): 내용 또는 null, isIgnored(paths): git-ignored 여부.
 */
export function checkDocs({ files, read, isIgnored = () => false, config }) {
  const tree = createTree(files);
  const docs = documentsOf(files);
  const failures = [];
  const allowUsed = new Set();
  const allowed = (doc, check, match) => {
    const index = config.allow.findIndex(
      (entry) =>
        entry.path === doc &&
        entry.check === check &&
        (entry.match == null || entry.match === match),
    );
    if (index !== -1) {
      allowUsed.add(index);
    }
    return index !== -1;
  };
  const report = (doc, line, check, message, match) => {
    if (!allowed(doc, check, match)) {
      failures.push({ doc, line, check, message });
    }
  };
  for (const doc of docs) {
    const text = read(doc);
    if (text == null) {
      continue;
    }
    if (!isFrozen(doc)) {
      for (const [index, line] of stripFences(text).entries()) {
        for (const code of extractCodeSpans(line)) {
          if (!isPathCandidate(code) || pathExists(tree, doc, code)) {
            continue;
          }
          if (isIgnored(pathCandidates(doc, code))) {
            continue;
          }
          report(doc, index + 1, 'path', `없는 경로: \`${code}\``, code);
        }
      }
      const limit = lineLimitOf(doc, config);
      const count = countLines(text);
      if (count > limit) {
        report(doc, count, 'limit', `${count}줄이다(한도 ${limit}줄)`);
      }
    }
    checkAgentFile(doc, text, config, report);
  }
  checkAgentsSize(docs, read, config, report);
  checkSkillLinks(docs, tree, report);
  checkUiDocs(tree, report);
  checkCommentPaths({ files, read, tree, isIgnored, report });

  for (const [index, entry] of config.allow.entries()) {
    if ((entry.reason ?? '').trim() === '') {
      failures.push({
        doc: entry.path,
        line: 1,
        check: 'allow',
        message: '허용 항목에 reason이 없다',
      });
    }
    if (!allowUsed.has(index)) {
      const what = entry.match == null ? entry.check : `${entry.check} ${entry.match}`;
      failures.push({
        doc: entry.path,
        line: 1,
        check: 'allow-stale',
        message: `더 걸리지 않는 허용 항목(${what})을 지운다`,
      });
    }
  }
  return { docs: docs.length, failures };
}

const IDENT_SHAPE =
  /^(use[A-Z]\w+|[A-Z]\w*(Policy|Api|Service|Repository|Store|StoredValue|Schema|UseCase|Port|Gateway)|[a-z]\w*(Schema|StoredValue)|[A-Z][A-Z0-9]*(_[A-Z0-9]+){2,})$/;
const PLACEHOLDER_IDENT = /X[A-Z]|X$|^x[A-Z]/;
const CODE_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|json)$/;

// 정밀도가 낮아(의도한 반례·외부 API·지운 이름 기록) 게이트에 넣지 않고 사람이 읽는 보고만 낸다.
export function findMissingIdents({ files, read }) {
  const tokens = new Set();
  for (const file of files) {
    if (CODE_FILE.test(file) && !file.includes('node_modules/')) {
      for (const token of (read(file) ?? '').match(/[A-Za-z_$][\w$]*/g) ?? []) {
        tokens.add(token);
      }
    }
  }
  const missing = new Map();
  for (const doc of unfrozenDocumentsOf(files)) {
    for (const [index, line] of stripFences(read(doc) ?? '').entries()) {
      for (const code of extractCodeSpans(line)) {
        const name = /^([A-Za-z_$][\w$]*)(\(\))?$/.exec(code)?.[1];
        if (name == null || !IDENT_SHAPE.test(name) || PLACEHOLDER_IDENT.test(name)) {
          continue;
        }
        if (tokens.has(name)) {
          continue;
        }
        missing.set(name, [...(missing.get(name) ?? []), `${doc}:${index + 1}`]);
      }
    }
  }
  return missing;
}

function trackedFiles() {
  const output = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    {
      cwd: repositoryRoot,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  return [...new Set(output.split('\0').filter((file) => file !== ''))].filter((file) =>
    existsSync(resolve(repositoryRoot, file)),
  );
}

// 하나라도 무시 대상이면 exit 0, 없으면 1이다. `-q`는 경로 하나에만 쓸 수 있다.
function gitIgnored(paths) {
  try {
    execFileSync('git', ['check-ignore', '--no-index', ...paths], {
      cwd: repositoryRoot,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

function readRepositoryFile(path) {
  try {
    return readFileSync(resolve(repositoryRoot, path), 'utf8');
  } catch {
    return null;
  }
}

// 링크·앵커(GitHub 제목 slug)는 remark-validate-links가 본다.
function validateLinks(docs) {
  try {
    execFileSync(
      process.execPath,
      [
        REMARK_CLI,
        '--quiet',
        '--frail',
        '--no-stdout',
        '--no-config',
        '--no-ignore',
        '--use',
        'remark-validate-links',
        ...docs,
      ],
      { cwd: repositoryRoot, stdio: ['ignore', 'inherit', 'inherit'] },
    );
    return true;
  } catch {
    return false;
  }
}

function main() {
  const config = JSON.parse(
    readFileSync(resolve(repositoryRoot, 'scripts/docs/docs-check.config.json'), 'utf8'),
  );
  const files = trackedFiles();
  if (process.argv.includes('--idents')) {
    const missing = findMissingIdents({ files, read: readRepositoryFile });
    for (const [name, places] of [...missing].toSorted()) {
      process.stdout.write(
        `${name}\t${places.slice(0, 3).join(', ')}${places.length > 3 ? ` (+${places.length - 3})` : ''}\n`,
      );
    }
    process.stdout.write(`idents: 코드에 없는 식별자 ${missing.size}개(보고만, 실패 아님)\n`);
    return;
  }
  const { docs, failures } = checkDocs({
    files,
    read: readRepositoryFile,
    isIgnored: gitIgnored,
    config,
  });
  for (const failure of failures) {
    process.stderr.write(`${failure.doc}:${failure.line} ${failure.check} ${failure.message}\n`);
  }
  const linksValid = validateLinks(unfrozenDocumentsOf(files));
  process.stdout.write(
    `docs-check: 문서 ${docs}개, 실패 ${failures.length}개${linksValid ? '' : ', 링크 실패(위 remark 출력)'}\n`,
  );
  if (failures.length > 0 || !linksValid) {
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  main();
}
