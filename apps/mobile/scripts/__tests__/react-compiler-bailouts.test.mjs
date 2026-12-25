import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const APP_ROOT = path.resolve(import.meta.dirname, '../..');
// 앱 번들과 같은 컴파일러 옵션을 쓰려고 babel-preset-expo가 넘기는 설정 그대로 돌린다
const PRESET_PATH = require.resolve('babel-preset-expo', { paths: [APP_ROOT] });
const babel = require(require.resolve('@babel/core', { paths: [PRESET_PATH] }));

// React Compiler가 건너뛰는 파일. 이 파일의 메모(useMemo·useCallback)는 이유 주석과 함께 손으로 둔다
const KNOWN_BAILOUTS = [
  // try…finally, catch 없는 try, try 안 조건식
  'src/shared/hooks/use-refresh.ts',
  // 훅을 prop 값으로 받는 DI
  'src/shared/providers/language-provider.tsx',
  'src/shared/providers/local-date-provider.tsx',
  // 매개변수 기본값에 둔 멤버 접근·JSX·함수
  'src/features/device/widget/components/widgets.android.tsx',
  'src/shared/ui/bottom-sheet/use-sheet-route.ts',
  'src/shared/ui/inline-alert/inline-alert.tsx',
];

function listSourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return listSourceFiles(entryPath);
    }
    const isSource = /\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name);
    return isSource ? [entryPath] : [];
  });
}

function compile(file) {
  const events = [];
  const { code } = babel.transformSync(readFileSync(file, 'utf8'), {
    filename: file,
    configFile: false,
    babelrc: false,
    presets: [
      [
        PRESET_PATH,
        { 'react-compiler': { logger: { logEvent: (_file, event) => events.push(event) } } },
      ],
    ],
    caller: {
      name: 'metro',
      bundler: 'metro',
      platform: 'ios',
      isDev: false,
      isServer: false,
      supportsReactCompiler: true,
    },
  });
  return { file: path.relative(APP_ROOT, file), events, code };
}

// 워클릿 플러그인은 UI 스레드로 보낼 본문을 `_worklet_…_init_data`의 `code` 문자열로 남긴다
function getWorkletBodies(code) {
  return Array.from(
    code.matchAll(/_worklet_\d+_init_data\s*=\s*\{\s*code:\s*"((?:[^"\\]|\\.)*)"/g),
    ([, body]) => body,
  );
}

const compiledFiles = [
  ...listSourceFiles(path.join(APP_ROOT, 'src')),
  ...listSourceFiles(path.join(APP_ROOT, 'app')),
].map(compile);

test('React Compiler가 건너뛰는 파일이 정해진 목록과 같다', () => {
  // When
  const bailouts = compiledFiles
    .filter(({ events }) =>
      events.some(({ kind }) => kind === 'CompileError' || kind === 'PipelineError'),
    )
    .map(({ file }) => file)
    .toSorted();

  // Then
  assert.deepEqual(bailouts, KNOWN_BAILOUTS.toSorted());
});

// 컴파일러는 아무것도 잡지 않는 콜백을 모듈 함수 `_temp`로 빼낸다. worklet이 아니라 UI 스레드에서 부르면 멈춘다
test('worklet은 React Compiler가 빼낸 함수를 부르지 않는다', () => {
  // When
  const worklets = compiledFiles.flatMap(({ file, code }) =>
    getWorkletBodies(code).map((body) => ({ file, body })),
  );
  const filesCallingOutlined = worklets
    .filter(({ body }) => /\b_temp\d*\b/.test(body))
    .map(({ file }) => file);

  // Then
  assert.notEqual(worklets.length, 0);
  assert.deepEqual(filesCallingOutlined, []);
});
