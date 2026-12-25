import { createRuleTester } from '../rule-tester.mjs';
import rules from './color.mjs';

const tester = createRuleTester();

tester.run('no-raw-color', rules['no-raw-color'], {
  valid: [
    '<Box className="bg-white dark:bg-gray-2" />',
    '<Text className="text-main" />',
    // 앱의 회색은 테마를 따르는 토큰이고, 100단계 꼴만 Tailwind 색표다
    '<Box className="border-gray-10 bg-gray-1/50" />',
    '<Box className="shadow-[0px_6px_24px_rgba(0,0,0,0.12)]" />',
    '<Box className="size-[72px] bg-(--card)" />',
    "const color = useResolvedColor('text-gray-5');",
    "const hashtag = '#할일';",
    "const href = '#section';",
  ],
  invalid: [
    { code: "const BRAND = '#FF6B43';", errors: [{ message: /^#FF6B43: / }] },
    { code: "const GLEAM_COLORS = ['#ffffff00', 'rgba(0, 0, 0, 0.4)'];", errors: 2 },
    { code: 'const card = `rgba(${tint},${alpha})`;', errors: 1 },
    {
      code: "const STYLE = { foreground: 'text-[#BD2850] dark:text-[#FF84A5]' };",
      errors: [{ message: /^text-\[#BD2850\]: / }],
    },
    { code: '<Box className="bg-[rgba(74,222,128,0.24)]" />', errors: 1 },
    { code: '<Box className="bg-yellow-300" />', errors: [{ message: /^bg-yellow-300: / }] },
    { code: "cn('rounded-full', isOn && 'dark:border-b-red-500/20');", errors: 1 },
    { code: '<Path stroke="#1E2333" />', errors: 1 },
  ],
});
