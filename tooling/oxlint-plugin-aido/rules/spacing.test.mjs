import { createRuleTester } from '../rule-tester.mjs';
import rules from './spacing.mjs';

const tester = createRuleTester();

tester.run('spacing-scale', rules['spacing-scale'], {
  valid: [
    '<Spacing size={16} />',
    '<HStack gap={8} />',
    '<Grid gap={10} />',
    '<HStack gap={isCompact ? 12 : 20} />',
    'const CARD_GAP = 12;\nconst view = <VStack gap={CARD_GAP} />;',
    '<Box gap={gap} />',
    '<Box width={10} />',
    '<Icon size={14} />',
    { code: '<Box gap={10} />', options: [{ allowed: [10] }] },
  ],
  invalid: [
    { code: '<Spacing size={22} />', errors: 1 },
    { code: '<HStack gap={5} />', errors: 1 },
    { code: '<HStack gap={isCompact ? 5 : 20} />', errors: 1 },
    { code: 'const view = <VStack gap={HEADER_GAP} />;\nconst HEADER_GAP = 22;', errors: 1 },
    { code: '<Box gap={10} />', options: [{ allowed: [8, 12] }], errors: 1 },
  ],
});

tester.run('no-arbitrary-spacing-class', rules['no-arbitrary-spacing-class'], {
  valid: [
    '<View className="px-4.5 gap-0.5" />',
    '<View className="absolute top-[8px] size-[15px] h-[32px]" />',
    '<View className="px-[var(--gutter)]" />',
    "const label = '여백 18px';",
  ],
  invalid: [
    {
      code: '<View className="px-[18px]" />',
      errors: [{ message: /같은 값 토큰으로 바꾸세요: px-4\.5/u }],
    },
    { code: '<View className="flex-row gap-[3px] pl-[7px] pr-[9px]" />', errors: 3 },
    {
      code: '<View className="-ml-[7.5px]" />',
      errors: [{ message: /7\.5px와 같은 토큰이 없습니다/u }],
    },
    { code: "<View className={cn('pb-[18px]', isActive && 'bg-accent')} />", errors: 1 },
    { code: '<FlatList contentContainerClassName="pt-[22px]" />', errors: 1 },
    { code: "const card = tv({ base: 'dark:mt-[9px]' });", errors: 1 },
    { code: 'const inset = `pt-[22px] ${extra}`;', errors: 1 },
  ],
});

tester.run('one-spacing-notation', rules['one-spacing-notation'], {
  valid: [
    '<VStack gap={8} className="px-4 pt-2" />',
    '<HStack className="flex-wrap gap-x-3 gap-y-1" />',
    '<HStack gap={8} className="md:gap-4" />',
    '<PressableFeedback className="flex-row gap-2" />',
    '<Card.Body className="gap-2" />',
  ],
  invalid: [
    { code: '<VStack className="gap-2" />', errors: [{ message: /gap=\{8\}/u }] },
    { code: '<HStack className="items-center gap-1.5" />', errors: [{ message: /gap=\{6\}/u }] },
    { code: "<Box className={cn('gap-3', className)} />", errors: 1 },
  ],
});

tester.run('component-outer-spacing', rules['component-outer-spacing'], {
  valid: [
    'export function PlanBadge({ className }) { return <View className={cn("flex-row gap-2 px-3", className)} />; }',
    'export function PlanBadge() { return <View className="flex-1 p-4" />; }',
    'function LocalPill() { return <View className="mt-4 self-start" />; }',
    'export function TodoList() { return <View className="gap-2"><Text className="mt-2" /></View>; }',
    'export function TodoList() { const renderItem = () => <View className="mt-2" />; return <List renderItem={renderItem} />; }',
    'export function TodoList() { return <><View className="mt-2" /></>; }',
    'export function TodoList() { return <View className="max-w-96 min-h-0" />; }',
  ],
  invalid: [
    { code: 'export function SubTodoIndent() { return <View className="ml-8" />; }', errors: 1 },
    {
      code: 'export function PlanPill({ className }) { return <View className={cn("self-start px-3", className)} />; }',
      errors: 1,
    },
    {
      code: 'export default function Notice({ isWide }) { if (isWide) { return <View className="md:-mt-2" />; } return <Box className="mt-1" />; }',
      errors: 2,
    },
    {
      code: 'export function Screen() { return <SafeAreaView edges={["top"]} className="flex-1" />; }',
      errors: 1,
    },
    {
      code: 'export function Banner({ isShown }) { return isShown ? <View className="mx-4" /> : null; }',
      errors: 1,
    },
  ],
});
