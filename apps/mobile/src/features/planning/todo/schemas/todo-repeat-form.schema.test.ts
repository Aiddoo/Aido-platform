import { DAYS_OF_WEEK } from '@aido/api/vocabulary';
import { createDateKey } from '@src/testing/date-key';

import {
  createTodoRepeatFormValues,
  findTodoRepeatFormIssue,
  todoRepeatFormSchema,
  toTodoRepeat,
  type TodoRepeatFormIssue,
  type TodoRepeatFormValues,
} from './todo-repeat-form.schema';

const THURSDAY = createDateKey('2026-11-05');
const NEVER = { type: 'NEVER' } as const;

function createValues(overrides: Partial<TodoRepeatFormValues> = {}): TodoRepeatFormValues {
  return { ...createTodoRepeatFormValues(THURSDAY), ...overrides };
}

const until = (date: string) => ({ type: 'UNTIL', date: createDateKey(date) }) as const;

describe('todoRepeatFormSchema', () => {
  const REJECTED: [string, Partial<TodoRepeatFormValues>, TodoRepeatFormIssue, string][] = [
    ['매주인데 요일 없음', { weekdays: [] }, 'no-weekdays', 'weekdays'],
    ['2주마다인데 요일 없음', { frequency: 'BIWEEKLY', weekdays: [] }, 'no-weekdays', 'weekdays'],
    [
      '첫 회차 하루 전에 끝남',
      { weekdays: ['MON'], end: until('2026-11-08') },
      'no-occurrence',
      'end',
    ],
  ];

  it.each(REJECTED)('%s은 확인할 수 없다', (_title, overrides, issue, path) => {
    // Given
    const values = createValues(overrides);

    // When
    const result = todoRepeatFormSchema.safeParse(values);

    // Then
    expect(findTodoRepeatFormIssue(values)).toBe(issue);
    expect(result.error?.issues).toMatchObject([{ message: issue, path: [path] }]);
  });

  const ACCEPTED: [string, Partial<TodoRepeatFormValues>][] = [
    ['처음 값', {}],
    ['요일이 비어 있는 매월', { frequency: 'MONTHLY', weekdays: [] }],
    ['요일이 비어 있는 매일', { frequency: 'DAILY', weekdays: [] }],
    ['첫 회차 날에 끝남', { weekdays: ['MON'], end: until('2026-11-09') }],
  ];

  it.each(ACCEPTED)('%s은 확인할 수 있다', (_title, overrides) => {
    // When
    const result = todoRepeatFormSchema.safeParse(createValues(overrides));

    // Then
    expect(result.success).toBe(true);
  });
});

describe('toTodoRepeat', () => {
  it.each([
    {
      name: '처음 값은 시작일의 요일에 매주 끝없이',
      overrides: {},
      expected: { frequency: 'WEEKLY', interval: 1, weekdays: ['THU'], end: NEVER },
    },
    {
      name: '누른 순서와 상관없이 요일은 월요일부터',
      overrides: { weekdays: ['FRI', 'MON'] },
      expected: { frequency: 'WEEKLY', interval: 1, weekdays: ['MON', 'FRI'], end: NEVER },
    },
    {
      name: '매주 7요일은 매일',
      overrides: { weekdays: [...DAYS_OF_WEEK] },
      expected: { frequency: 'DAILY', end: NEVER },
    },
    {
      name: '2주마다 7요일은 한 주를 쉬어 매일이 아니다',
      overrides: { frequency: 'BIWEEKLY', weekdays: [...DAYS_OF_WEEK] },
      expected: { frequency: 'WEEKLY', interval: 2, weekdays: [...DAYS_OF_WEEK], end: NEVER },
    },
    {
      name: '매월은 시작일의 날짜에',
      overrides: { frequency: 'MONTHLY' },
      expected: { frequency: 'MONTHLY', monthDay: 5, end: NEVER },
    },
  ] satisfies { name: string; overrides: Partial<TodoRepeatFormValues>; expected: unknown }[])(
    '$name',
    ({ overrides, expected }) => {
      // When
      const repeat = toTodoRepeat(createValues(overrides));

      // Then
      expect(repeat).toEqual(expected);
    },
  );
});
