import { createTodoFormValues } from '@src/features/planning/todo/__tests__/todo.fixtures';
import type { TitleSchedule } from '@src/features/planning/todo/domains/title-schedule.model';
import { createDateKey } from '@src/testing/date-key';
import { range } from 'es-toolkit';

import type { TodoCreateFormValues } from '../schemas/todo-create-form.schema';
import {
  toChosenTodoCreateFormValues,
  toResumedTodoCreateFormValues,
  toTodoCreateFormValues,
  toTodoCreation,
  toWrittenTodoFormValues,
} from './todo-create.mapper';

const TODAY = createDateKey('2026-12-21');
const TOMORROW = createDateKey('2026-12-22');

function createCreateFormValues(overrides: Partial<TodoCreateFormValues> = {}) {
  return {
    ...createTodoFormValues({ title: '회의', startDate: TODAY }),
    subTodoTitles: [],
    titleSchedule: null,
    ignoredTitleTexts: [],
    ...overrides,
  };
}

// "내일 3시 회의"를 읽은 값
const WRITTEN_TOMORROW_3PM: TitleSchedule = {
  title: '회의',
  startDate: TOMORROW,
  scheduledTime: '15:00',
  repeat: null,
  spans: [
    { start: 0, end: 2, text: '내일' },
    { start: 3, end: 5, text: '3시' },
  ],
};

describe('toWrittenTodoFormValues', () => {
  it('제목에서 읽은 날짜와 시각을 칸에 담고 읽은 글을 뺀 제목을 쓴다', () => {
    // Given
    const values = createCreateFormValues({
      title: '내일 3시 회의',
      titleSchedule: WRITTEN_TOMORROW_3PM,
    });

    // When
    const written = toWrittenTodoFormValues(values);

    // Then
    expect(written).toMatchObject({
      title: '회의',
      startDate: TOMORROW,
      scheduledTime: '15:00',
      isAllDay: false,
    });
    expect(written).not.toHaveProperty('titleSchedule');
    expect(written).not.toHaveProperty('subTodoTitles');
  });

  it('읽은 글이 없으면 고른 값과 쓴 제목 그대로다', () => {
    // Given
    const values = createCreateFormValues({ title: '내일 회의' });

    // When
    const written = toWrittenTodoFormValues(values);

    // Then
    expect(written).toMatchObject({ title: '내일 회의', startDate: TODAY, isAllDay: true });
  });
});

describe('toChosenTodoCreateFormValues', () => {
  it('글로 쓴 날짜를 칩으로 바꾸면 고른 날짜가 이기고 그 글은 더는 읽지 않는다', () => {
    // Given
    const values = createCreateFormValues({
      title: '내일 3시 회의',
      titleSchedule: WRITTEN_TOMORROW_3PM,
    });
    const shown = toWrittenTodoFormValues(values);

    // When
    const chosen = toChosenTodoCreateFormValues(values, { ...shown, startDate: TODAY });

    // Then
    expect(chosen).toMatchObject({
      title: '내일 3시 회의',
      startDate: TODAY,
      scheduledTime: '15:00',
      isAllDay: false,
      titleSchedule: null,
      ignoredTitleTexts: ['내일', '3시'],
    });
  });

  it('일정이 아닌 칩만 바꾸면 읽은 일정은 글에 맡겨 두고 고른 칸만 바꾼다', () => {
    // Given
    const values = createCreateFormValues({
      title: '내일 3시 회의',
      titleSchedule: WRITTEN_TOMORROW_3PM,
    });
    const shown = toWrittenTodoFormValues(values);

    // When
    const chosen = toChosenTodoCreateFormValues(values, { ...shown, priority: 'HIGH' });

    // Then
    expect(chosen).toMatchObject({
      title: '내일 3시 회의',
      priority: 'HIGH',
      startDate: TODAY,
      isAllDay: true,
      titleSchedule: WRITTEN_TOMORROW_3PM,
      ignoredTitleTexts: [],
    });
  });

  it.each([
    {
      name: '반복',
      chosenField: { repeat: { frequency: 'DAILY', end: { type: 'NEVER' } } },
    },
    { name: '끝나는 날', chosenField: { endDate: createDateKey('2026-12-24') } },
  ] satisfies { name: string; chosenField: Partial<TodoCreateFormValues> }[])(
    '글에 없는 $name만 고르면 글로 쓴 날짜와 시각은 그대로 읽어 제목에서 뺀다',
    ({ chosenField }) => {
      // Given
      const values = createCreateFormValues({
        title: '내일 3시 회의',
        titleSchedule: WRITTEN_TOMORROW_3PM,
      });
      const shown = toWrittenTodoFormValues(values);

      // When
      const chosen = toChosenTodoCreateFormValues(values, { ...shown, ...chosenField });

      // Then
      expect(chosen.ignoredTitleTexts).toEqual([]);
      expect(toWrittenTodoFormValues(chosen)).toMatchObject({
        title: '회의',
        startDate: TOMORROW,
        scheduledTime: '15:00',
        isAllDay: false,
        ...chosenField,
      });
    },
  );

  it('읽은 글이 없으면 칩으로 고른 값을 그대로 담는다', () => {
    // Given
    const values = createCreateFormValues();

    // When
    const chosen = toChosenTodoCreateFormValues(values, { ...values, startDate: TOMORROW });

    // Then
    expect(chosen).toMatchObject({ title: '회의', startDate: TOMORROW, titleSchedule: null });
  });
});

describe('toTodoCreation', () => {
  it('빈 줄을 뺀 하위 할 일과 내용이 아닌 분석 값을 함께 낸다', () => {
    // Given
    const values = createCreateFormValues({
      title: '내일 3시 회의',
      titleSchedule: WRITTEN_TOMORROW_3PM,
      subTodoTitles: [' 자료 준비 ', '', '회의실 예약'],
    });

    // When
    const creation = toTodoCreation(values, { isCopy: true });

    // Then
    expect(creation.values).toMatchObject({ title: '회의', startDate: TOMORROW });
    expect(creation.subTodoTitles).toEqual(['자료 준비', '회의실 예약']);
    expect(creation.composition).toEqual({
      subTodoCount: 2,
      hasTitleSchedule: true,
      isCopy: true,
    });
  });

  it('하위 할 일은 서버 한도인 20개까지만 보낸다', () => {
    // Given
    const values = createCreateFormValues({
      subTodoTitles: range(25).map((index) => `항목 ${index + 1}`),
    });

    // When
    const creation = toTodoCreation(values, { isCopy: false });

    // Then
    expect(creation.subTodoTitles).toHaveLength(20);
    expect(creation.composition.subTodoCount).toBe(20);
  });
});

describe('toTodoCreateFormValues', () => {
  it('복제한 값은 반복 없이 열고 제목에 남은 날짜 글은 읽지 않게 둔다', () => {
    // Given
    const { repeat: _repeat, ...fields } = createTodoFormValues({
      title: '내일 회의',
      startDate: TODAY,
    });

    // When
    const values = toTodoCreateFormValues({ ...fields, subTodoTitles: ['자료 준비'] }, ['내일']);

    // Then
    expect(values).toMatchObject({
      title: '내일 회의',
      startDate: TODAY,
      repeat: null,
      subTodoTitles: ['자료 준비'],
      titleSchedule: null,
      ignoredTitleTexts: ['내일'],
    });
  });
});

describe('toResumedTodoCreateFormValues', () => {
  it('시작일을 옮기면 기간 길이를 지키고 카테고리와 읽은 글은 받은 값이다', () => {
    // Given
    const draft = createCreateFormValues({
      startDate: createDateKey('2026-12-10'),
      endDate: createDateKey('2026-12-12'),
      categoryId: 9,
      titleSchedule: { ...WRITTEN_TOMORROW_3PM, startDate: TODAY },
    });

    // When
    const values = toResumedTodoCreateFormValues(draft, {
      startDate: TODAY,
      categoryId: 2,
      titleSchedule: WRITTEN_TOMORROW_3PM,
    });

    // Then
    expect(values).toMatchObject({
      startDate: '2026-12-21',
      endDate: '2026-12-23',
      categoryId: 2,
      titleSchedule: WRITTEN_TOMORROW_3PM,
    });
  });

  it('날짜가 그대로면 시작일과 다른 날로 고른 매월 반복을 바꾸지 않는다', () => {
    // Given
    const repeat = { frequency: 'MONTHLY', monthDay: 5, end: { type: 'NEVER' } } as const;
    const draft = createCreateFormValues({ startDate: TODAY, repeat });

    // When
    const values = toResumedTodoCreateFormValues(draft, {
      startDate: TODAY,
      categoryId: 1,
      titleSchedule: null,
    });

    // Then
    expect(values.repeat).toEqual(repeat);
  });
});
