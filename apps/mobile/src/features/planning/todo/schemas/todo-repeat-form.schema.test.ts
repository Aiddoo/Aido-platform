import { DAYS_OF_WEEK } from '@aido/api/vocabulary';
import { createDateKey } from '@src/testing/date-key';

import type { TodoRepeat } from '../domains/todo-repeat.model';
import {
  createTodoRepeatFormValues,
  todoRepeatFormSchema,
  type TodoRepeatFormValues,
} from './todo-repeat-form.schema';

const THURSDAY = createDateKey('2026-11-05');
const NEVER = { type: 'NEVER' } as const;

function createValues(overrides: Partial<TodoRepeatFormValues> = {}): TodoRepeatFormValues {
  return { ...createTodoRepeatFormValues(THURSDAY), ...overrides };
}

function until(date: string) {
  return { type: 'UNTIL', date: createDateKey(date) } as const;
}

describe('todoRepeatFormSchema', () => {
  const REJECTED: [string, Partial<TodoRepeatFormValues>, string, keyof TodoRepeatFormValues][] = [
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
    expect(result.error?.issues).toMatchObject([{ code: 'custom', message: issue, path: [path] }]);
  });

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
      name: '요일을 비워도 매월은 시작일의 날짜에 반복한다',
      overrides: { frequency: 'MONTHLY', weekdays: [] },
      expected: { frequency: 'MONTHLY', monthDay: 5, end: NEVER },
    },
    {
      name: '매일은 고른 요일이 없어도 된다',
      overrides: { frequency: 'DAILY', weekdays: [] },
      expected: { frequency: 'DAILY', end: NEVER },
    },
    {
      name: '첫 회차 날에 끝나면 그날까지 반복한다',
      overrides: { weekdays: ['MON'], end: until('2026-11-09') },
      expected: { frequency: 'WEEKLY', interval: 1, weekdays: ['MON'], end: until('2026-11-09') },
    },
  ] satisfies { name: string; overrides: Partial<TodoRepeatFormValues>; expected: TodoRepeat }[])(
    '$name',
    ({ overrides, expected }) => {
      // Given
      const values = createValues(overrides);

      // When
      const repeat = todoRepeatFormSchema.parse(values);

      // Then
      expect(repeat).toEqual(expected);
    },
  );
});
