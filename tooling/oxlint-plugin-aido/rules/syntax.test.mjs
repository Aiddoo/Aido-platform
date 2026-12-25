import { createRuleTester } from '../rule-tester.mjs';
import rules from './syntax.mjs';

const tester = createRuleTester();

tester.run('no-switch-statement', rules['no-switch-statement'], {
  valid: ["const label = match(kind).with('a', () => 1).exhaustive();", 'if (kind === 1) {}'],
  invalid: [
    { code: 'switch (kind) { case 1: break; }', errors: 1 },
    { code: 'const toLabel = (kind) => { switch (kind) { case 1: return "a"; } };', errors: 1 },
    { code: 'class Labels { of(kind) { switch (kind) { default: return ""; } } }', errors: 1 },
  ],
});

tester.run('no-strict-nullish', rules['no-strict-nullish'], {
  valid: ['if (value == null) {}', 'if (value != undefined) {}', "if (value === '') {}"],
  invalid: [
    { code: 'if (value === null) {}', errors: 1 },
    { code: 'if (undefined !== value) {}', errors: 1 },
  ],
});

tester.run('range-comparison-order', rules['range-comparison-order'], {
  valid: [
    'const inRange = min <= value && value <= max;',
    'const both = 0 < a && 0 > b;',
    'const sameDirection = a < b && b < c;',
  ],
  invalid: [
    { code: 'const inRange = value >= min && value <= max;', errors: 1 },
    { code: 'const inRange = ready && value > min && value < max;', errors: 1 },
    { code: 'const inRange = min < value && max > value;', errors: 1 },
  ],
});

tester.run('function-declaration', rules['function-declaration'], {
  valid: [
    'function toLabel() {}',
    'const Label = styled(Text);',
    'const Row = memo(function Row() { return null; });',
    'function Screen() { const onPress = () => {}; }',
    'function createIds() { function* generate() { yield 1; } return generate(); }',
    'function parse() { function isText(value: unknown): value is string { return true; } return isText; }',
    'function parse() { function assertText(value: unknown): asserts value is string {} return assertText; }',
    'function parse() { function read(a: string): string; function read(a: number): number; function read(a: any) { return a; } return read; }',
  ],
  invalid: [
    { code: 'const toLabel = () => {};', errors: 1 },
    { code: 'export const toLabel = function () {};', errors: 1 },
    { code: 'const Row = memo(() => null);', errors: 1 },
    { code: 'const Input = forwardRef((props, ref) => null) as typeof Base;', errors: 1 },
    { code: 'function Screen() { function onPress() {} return onPress; }', errors: 1 },
    {
      code: 'const createStore = memo(function Store() { function set() {} return set; });',
      errors: 1,
    },
    { code: 'function createStore() { if (ready) { function set() {} } }', errors: 1 },
    { code: 'function run(kind) { switch (kind) { case 1: function set() {} } }', errors: 1 },
  ],
});

tester.run('worklet-param-default', rules['worklet-param-default'], {
  valid: [
    "function clamp(value, min) { 'worklet'; return value; }",
    'function clamp(value = 0) { return value; }',
  ],
  invalid: [
    { code: "function clamp(value, min = 0) { 'worklet'; return value; }", errors: 1 },
    { code: "const clamp = ({ min = 0 }) => { 'worklet'; return min; };", errors: 1 },
    { code: "const clamp = ([first = 0]) => { 'worklet'; return first; };", errors: 1 },
  ],
});

const LIMITS_IMPORT = "import { TODO_LIMITS } from '@aido/api/vocabulary';\n";
const MODEL_FIELDS = [{ modelFields: true }];

tester.run('no-business-comparison', rules['no-business-comparison'], {
  valid: [
    'const isAdmin = UserPolicy.isAdmin(user);',
    'const same = role == USER_ROLE.ADMIN;',
    // modelFields를 켜지 않은 자리(domains 밖의 훅·view-model)는 역할과 출처만 본다
    "const isWeekly = repeat.frequency === 'WEEKLY';",
    `${LIMITS_IMPORT}const isFull = TODO_LIMITS.TITLE_MAX_LENGTH <= title.length;`,
    { code: 'hasTodoPriority(value.priority);', options: MODEL_FIELDS },
    // 판별 유니온의 갈래, 폼 칸이 고른 값, 고르는 중인 화면 상태
    { code: "const isNew = current.kind === 'NEW_CATEGORY';", options: MODEL_FIELDS },
    { code: "const isTime = field.value === 'TIME';", options: MODEL_FIELDS },
    { code: "const isEndless = endType === 'NEVER';", options: MODEL_FIELDS },
    { code: "const isDark = theme.mode === 'dark';", options: MODEL_FIELDS },
    // 한도를 값으로 넘기는 것과 화면 상수 비교
    {
      code: `${LIMITS_IMPORT}const input = <Input maxLength={TODO_LIMITS.TITLE_MAX_LENGTH} />;`,
      options: MODEL_FIELDS,
    },
    { code: 'const isWide = SHEET_LIMITS.MAX_WIDTH < width;', options: MODEL_FIELDS },
  ],
  invalid: [
    { code: 'const isAdmin = user.role === USER_ROLE.ADMIN;', errors: 1 },
    { code: 'const isTrial = PREMIUM_SOURCE.TRIAL !== source;', errors: 1 },
    {
      code: 'const isAdmin = user.role === USER_ROLE.ADMIN;',
      options: MODEL_FIELDS,
      errors: [{ message: /역할과 프리미엄 출처/ }],
    },
    {
      code: "const hasPriority = value.priority != null && value.priority !== 'NONE';",
      options: MODEL_FIELDS,
      errors: [{ message: /업무 값과 비교/ }],
    },
    {
      code: "const isOn = 'TWENTY_FOUR_HOUR' === preference?.timeFormat;",
      options: MODEL_FIELDS,
      errors: 1,
    },
    {
      code: `${LIMITS_IMPORT}const isTooLong = value.trim().length > TODO_LIMITS.TITLE_MAX_LENGTH;`,
      options: MODEL_FIELDS,
      errors: [{ message: /업무 한도/ }],
    },
  ],
});

tester.run('no-locale-literal-comparison', rules['no-locale-literal-comparison'], {
  valid: [
    'const label = LABELS[locale];',
    "const isEmpty = name === '';",
    "const same = status === 'ok';",
    "const plan = type === 'en';",
    "const isSql = sourceLang === 'sql';",
    "const isSlangKo = slang === 'ko';",
    "const isGerman = filename === 'de';",
    "const isTypeScript = codeLanguage === 'typescript';",
    "const isRegionless = locale === 'en-us';",
    "const isUnderscored = locale === 'ko_KR';",
    "const isKorean = getLocale() === 'ko';",
    "const isKorean = user.getLocale?.() === 'ko';",
  ],
  invalid: [
    { code: "if (locale === 'ko') {}", errors: 1 },
    { code: "if (lang === 'ko') {}", errors: 1 },
    { code: "const english = 'en' !== input.locale;", errors: 1 },
    { code: "const korean = request.language == 'ko-KR';", errors: 1 },
    { code: "const traditional = deviceLocale === 'zh-Hant-TW';", errors: 1 },
    { code: "const korean = appLanguage === 'ko';", errors: 1 },
    { code: "const korean = user.preference?.locale === 'ko';", errors: 1 },
    { code: "const korean = locale! === 'ko';", errors: 1 },
    { code: "const korean = user!.locale === 'ko';", errors: 1 },
    { code: "const korean = (locale as string) === 'ko';", errors: 1 },
    { code: "switch (locale) { case 'en': break; }", errors: 1 },
    { code: "switch (user.preference?.locale) { case 'en': break; }", errors: 1 },
  ],
});
