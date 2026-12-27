import { createRuleTester } from '../rule-tester.mjs';
import rules from './design-tokens.mjs';

const tester = createRuleTester();

tester.run('text-style-by-props', rules['text-style-by-props'], {
  valid: [
    '<Text size="b2" weight="semibold" color="muted" className="flex-1 tabular-nums" />',
    '<Text color="onSky" className="text-on-sky/60 leading-[18px]" />',
    '<Text className="text-[52px] tracking-[-0.6px]" />',
    '<Text className="text-transparent" />',
    '<Chip.Label className="text-muted" />',
    '<AppToast.Text className="text-center" />',
    '<Box className="text-center" />',
  ],
  invalid: [
    { code: '<Text className="font-bold" />', errors: [{ message: /^font-bold: /u }] },
    { code: '<H3 className="text-center" />', errors: 1 },
    { code: '<WordWrapText className="mt-2 dark:text-muted" />', errors: 1 },
    { code: "<Text className={cn('flex-1', isDone && 'line-through')} />", errors: 1 },
    { code: "<Text className={isSelected ? 'text-b1' : 'text-b2'} />", errors: 2 },
  ],
});

tester.run('no-legacy-token', rules['no-legacy-token'], {
  valid: [
    '<Box className="rounded-3xl bg-surface" />',
    '<Box className="rounded-full border-outline bg-accent-soft" />',
    '<Text className="text-on-sky/60" />',
    "const label = 'gray-1';",
    "const route = 'plan-main';",
    "const label = t('theme.dark');",
    "const ids = 'light: a, dark: b';",
  ],
  invalid: [
    { code: '<Box className="bg-gray-1" />', errors: [{ message: /^bg-gray-1은 /u }] },
    { code: '<Box className="flex-1 dark:bg-main/20" />', errors: 2 },
    {
      code: '<Box className="bg-surface dark:bg-default" />',
      errors: [{ message: /^dark:bg-default: /u }],
    },
    { code: '<Box className="rounded-t-2xl" />', errors: 1 },
    { code: '<Icon colorClassName="text-white" />', errors: 1 },
    { code: "const color = useResolvedColor('text-error');", errors: 1 },
    { code: 'const card = `border-gray-3 ${extra}`;', errors: 1 },
  ],
});
