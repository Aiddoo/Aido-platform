import { createRuleTester } from '../rule-tester.mjs';
import rules from './conventions.mjs';

const tester = createRuleTester();

tester.run('no-class-method', rules['no-class-method'], {
  valid: [
    'class A { run = () => {}; }',
    'class A { constructor() {} get value() { return 1; } set value(v) {} }',
    'class A extends Error { toString() { return ""; } }',
    'class A extends ApiError { name() { return ""; } }',
    'class A extends React.Component { render() { return null; } }',
    'class A extends Component { componentDidCatch() {} }',
    'class A extends Base { override run() {} }',
  ],
  invalid: [
    { code: 'class A { run() {} }', errors: 1 },
    { code: 'class A { static create() {} }', errors: 1 },
    { code: 'class A extends Base { run() {} }', errors: 1 },
  ],
});

tester.run('no-class-arrow-field', rules['no-class-arrow-field'], {
  valid: [
    'class A { run() {} #save() {} static create() {} }',
    'class A { readonly #clock; count = 0; }',
    'class A { handlers = { run: () => {} }; }',
  ],
  invalid: [
    { code: 'class A { run = () => {}; }', errors: 1 },
    { code: 'class A { readonly #save = async () => {}; }', errors: 1 },
    { code: 'class A { static create = function () {}; }', errors: 1 },
    { code: 'class A { run = ((input) => input) satisfies Handler; }', errors: 1 },
  ],
});

tester.run('no-object-method-shorthand', rules['no-object-method-shorthand'], {
  valid: [
    'const a = { run: () => {} };',
    'const a = { run: function run() {} };',
    'const a = { get value() { return 1; } };',
    'const { run } = a;',
    'export const TodoPolicy = { canDelete(todo) { return this.canEdit(todo); } };',
    'const TodoPolicy = { canDelete(todo) { return true; } } as const;',
  ],
  invalid: [
    { code: 'const a = { run() {} };', errors: 1 },
    { code: 'const a = { async load() {} };', errors: 1 },
    { code: 'const a = { *gen() {} };', errors: 1 },
    { code: 'const todoPolicy = { canDelete() {} };', errors: 1 },
    { code: 'const TodoPolicy = { rules: { canDelete() {} } };', errors: 1 },
    { code: 'run({ canDelete() {} });', errors: 1 },
  ],
});

tester.run('dto-alias', rules['dto-alias'], {
  valid: [
    "import type { TodoResponse } from '@aido/api/contracts/todo/v1';",
    "import type { TodoResponse as TodoResponseDto } from '@aido/api/contracts/todo/v1';",
    "import type { TodoSchema as TodoRequestSchema } from '@aido/api/contracts/todo/v1';",
    "import { x as y } from 'other';",
    "import { todoSchema as remoteTodo } from '@aido/api/contracts/todo/v1';",
  ],
  invalid: [
    {
      code: "import type { TodoResponse as TodoDTO } from '@aido/api/contracts/todo/v1';",
      errors: 1,
    },
    { code: "import { type TodoResponse as Todo } from '@aido/api/contracts/todo/v1';", errors: 1 },
  ],
});

tester.run('time-constant-unit', rules['time-constant-unit'], {
  valid: [
    'const SHEET_DELAY_MS = 300;',
    'const CACHE_TTL_MINUTES = 5;',
    'const RETRY_INTERVAL_SECONDS = 30;',
    'const MAX_COUNT = 3;',
    'const SHEET_DELAY = getDelay();',
    'const sheetDelay = 300;',
  ],
  invalid: [
    { code: 'const SHEET_ANIMATION_DURATION = 300;', errors: 1 },
    { code: 'const STORE_PREMIUM_SYNC_DELAYS = [1000, 3000];', errors: 1 },
    { code: 'const REQUEST_TIMEOUT = 10 * 1000;', errors: 1 },
  ],
});

tester.run('query-data-alias', rules['query-data-alias'], {
  valid: [
    'const { data: todos } = useQuery(options);',
    'const { data: todos, isPending } = useSuspenseQuery(options);',
    'const { data } = useMutation(options);',
    'const { data } = parse(input);',
    'const query = useQuery(options);',
  ],
  invalid: [
    { code: 'const { data } = useQuery(options);', errors: 1 },
    { code: 'const { data, isPending } = useSuspenseQuery(options);', errors: 1 },
    { code: 'const { data } = useInfiniteQuery(options);', errors: 1 },
  ],
});

tester.run('no-return-type-of-hook', rules['no-return-type-of-hook'], {
  valid: [
    'type Result = ReturnType<typeof getValue>;',
    'type Result = Awaited<ReturnType<typeof load>>;',
    'type Hook = typeof useDatePicker;',
  ],
  invalid: [
    { code: 'type Picker = ReturnType<typeof useDatePicker>;', errors: 1 },
    { code: 'function f(picker: ReturnType<typeof useVoiceCaptureSession>) {}', errors: 1 },
  ],
});

tester.run('no-restating-comment', rules['no-restating-comment'], {
  valid: [
    '/** null은 반복 끝내기 */\n// oxlint-disable-next-line no-restricted-properties -- 생략과 뜻이 다르다\nconst x = 1;',
    '// 잠금 순서가 바뀌면 교착이 난다\nconst x = 1;',
    '/** 출시 앱 1.14 이하가 이 칸을 필수로 읽는다 */\nconst y = 2;',
    'const email = "user@example.com";',
    '// a - b 비교\nconst z = 3;',
    'interface RunDependencies { clock: Clock }\n/** 야간 전 마지막 알림이라 20:15에 고정한다 */\nclass Run {}',
    '/** 저장하지 않는 값 */\ninterface Draft { title: string }',
    '/** 못 찾으면 null */\nconst message = "할 일을 찾을 수 없습니다";',
    '/** null */\nconst text = "null";',
    'const x = {\n  /** 첫 칸은 비울 수 없다 */\n  a: 1, // 출시 앱이 읽는다\n};',
  ],
  invalid: [
    {
      code: '/**\n * 메모를 만든다\n * @param input 입력\n */\nfunction create(input) {}',
      errors: 1,
    },
    { code: '/**\n * @returns 결과\n */\nfunction read() {}', errors: 1 },
    { code: '/**\n * @example\n * create()\n */\nfunction create() {}', errors: 1 },
    { code: '// ========================\nconst a = 1;', errors: 1 },
    { code: '// ─── 조회 ───\nconst b = 1;', errors: 1 },
    { code: '/* ── 격리 대상 ───── */\nconst c = 1;', errors: 1 },
    { code: '/** 할 일을 만든다 */\ninterface CreateDependencies { clock: Clock }', errors: 1 },
    { code: '/** 할 일을 만든다 */\nexport interface CreateDependencies {}', errors: 1 },
    { code: '/** 만들기 정책 */\n/** 최대 개수 */\nconst d = 1;', errors: 1 },
    { code: '/** 만들기 정책 */\n\n// 최대 개수\nconst e = 1;', errors: 1 },
    { code: '/**\n * | 시각 | 알림 |\n * | 08:00 | 아침 |\n */\nconst f = 1;', errors: 1 },
    { code: '/**\n * ### 세션 관리\n */\nclass Session {}', errors: 1 },
    { code: '/** 관리자 권한이 필요합니다. */\nconst g = "관리자 권한이 필요합니다";', errors: 1 },
    { code: '// 관리자 권한이 필요합니다\nconst h = `관리자 권한이 필요합니다.`;', errors: 1 },
  ],
});

tester.run('disable-needs-reason', rules['disable-needs-reason'], {
  valid: [
    '// oxlint-disable-next-line aido/no-strict-nullish -- null은 비우기다\nconst x = 1;',
    'const y = 2; // oxlint-disable-line no-console, eqeqeq -- CLI 출력이다',
    '/* oxlint-disable aido/spacing-scale -- 글줄 간격이다 */\nconst z = 3;',
    '<Box>{/* oxlint-disable-next-line aido/spacing-scale -- 글줄 간격이다 */}<Spacing size={3} /></Box>;',
    '// oxlint-disable 주석은 이유와 함께 쓴다 -- 문서 문장\nconst a = 1;',
    '// 규칙을 끄려면 oxlint-disable-next-line을 쓴다\nconst b = 1;',
  ],
  invalid: [
    { code: '// oxlint-disable-next-line aido/no-strict-nullish\nconst x = 1;', errors: 1 },
    { code: '// oxlint-disable-next-line aido/no-strict-nullish --\nconst x = 1;', errors: 1 },
    { code: '// oxlint-disable-next-line -- 이유만 있다\nconst x = 1;', errors: 1 },
    { code: '/* eslint-disable */\nconst x = 1;', errors: 1 },
  ],
});
