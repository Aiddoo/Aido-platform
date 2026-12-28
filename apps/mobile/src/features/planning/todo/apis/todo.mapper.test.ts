import { dailyCompletionsRangeResponseSchema } from '@aido/api/contracts/daily-completion/v1';
import { todoSummaryResponseSchema, updateTodoSchema } from '@aido/api/contracts/todo/v1';
import { toInstant } from '@src/shared/date/instant';
import { createTestQueryClient } from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';

import { createParentTodo } from '../__tests__/sub-todo.fixtures';
import {
  createDailyCompletionsDto,
  createTodoDto,
  createTodoFormValues,
  createTodoItemResponseDto,
  createTodoListResponseDto,
  createTodoResourceLimitsDto,
} from '../__tests__/todo.fixtures';
import { dailyCompletionsResultSchema } from '../domains/daily-completion.model';
import { SubTodoPolicy } from '../domains/sub-todo.model';
import { todoDetailsSchema } from '../domains/todo-details.model';
import { todoListResultSchema } from '../domains/todo-list.model';
import type { TodoRepeat } from '../domains/todo-repeat.model';
import { todoSummarySchema } from '../domains/todo-summary.model';
import { TodoPolicy, todoSchema } from '../domains/todo.model';
import { todoDetailsEnvelopeSchema, todoListEnvelopeSchema } from '../schemas/todo-response.schema';
import {
  toUpdateTodoRequest,
  toCreateTodoRequest,
  toDailyCompletionsResult,
  toTodo,
  toTodoFormValues,
  toTodoDetails,
  toTodoListResult,
  toTodoResourceLimits,
  toTodoSummary,
} from './todo.mapper';

describe('toTodo', () => {
  it('서버 벽시계를 시간대와 상관없이 그대로 읽고 직렬화할 수 있다', () => {
    // Given
    const dto = createTodoDto({
      scheduledTime: '2026-03-08T01:00:00.000Z',
      scheduledLocalTime: '10:00',
    });

    // When
    const result = toTodo(dto);

    // Then
    expect(result.localTime).toBe('10:00');
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    expect(result.id).toBe(dto.id);
    expect(result.title).toBe(dto.title);
  });

  it.each([
    {
      name: '옮긴 회차는 원래 날짜를 보관한다',
      occurrenceDate: '2026-03-07',
      expected: '2026-03-07',
    },
    { name: '이 칸이 없는 할 일은 비운다', occurrenceDate: undefined, expected: null },
  ])('$name', ({ occurrenceDate, expected }) => {
    // Given
    const dto = createTodoDto({ startDate: '2026-03-08', occurrenceDate });

    // When
    const result = toTodo(dto);

    // Then
    expect(result.occurrenceDate).toBe(expected);
  });

  it('칸이 비어 있는 시간 행은 순간만 보관한다', () => {
    // Given
    const instant = '2026-03-08T01:00:00.000Z';
    const dto = createTodoDto({ scheduledTime: instant, scheduledLocalTime: null });

    // When
    const result = toTodo(dto);

    // Then
    expect(result.localTime).toBeNull();
    expect(result.scheduledAt).toBe(instant);
  });

  it('동일한 응답을 다시 받으면 기존 엔티티 참조를 유지한다', () => {
    // Given
    const queryClient = createTestQueryClient();
    const key = ['todo-cache-test'];
    const dto = createTodoDto();
    const todo = toTodo(dto);
    queryClient.setQueryData(key, [todo]);

    // When
    queryClient.setQueryData(key, [toTodo({ ...dto })]);

    // Then
    expect(queryClient.getQueryData<ReturnType<typeof toTodo>[]>(key)?.[0]).toBe(todo);
    expect(todoSchema.parse(todo)).toEqual(todo);
  });

  it('우선순위·알림 키가 없는 친구 할 일은 우선순위 없음과 기본 알림으로 읽는다', () => {
    // Given
    const { priority: _priority, reminderMinutes: _reminderMinutes, ...dto } = createTodoDto();

    // When
    const todo = toTodo(dto);

    // Then
    expect(todo.priority).toBe('NONE');
    expect(todo.reminderMinutes).toBeNull();
  });

  it('서버의 items를 항목 목록 하나로 받고 진행 숫자는 그 목록에서 센다', () => {
    // Given
    const dto = createTodoDto({
      recurrenceGroupId: 'recurring-group',
      items: [1, 2, 3, 4].map((id) => createTodoItemResponseDto({ id, completed: id === 1 })),
      itemStats: { total: 4, completed: 1 },
    });

    // When
    const todo = toTodo(dto);

    // Then
    expect(TodoPolicy.isRecurringTodo(todo)).toBe(true);
    expect(SubTodoPolicy.getSubTodoStats(todo.subTodos)).toEqual({ total: 4, completed: 1 });
    expect(todo).not.toHaveProperty('itemStats');
    expect(todo).not.toHaveProperty('items');
  });

  it('소유자 응답의 규칙을 앱 모델로 옮긴다', () => {
    // Given
    const dto = createTodoDto({
      recurrenceGroupId: 'series-1',
      repeat: { frequency: 'WEEKLY', interval: 2, weekdays: ['TUE'], end: { type: 'NEVER' } },
    });

    // When
    const todo = toTodo(dto);

    // Then
    expect(todo.repeat).toEqual({
      frequency: 'WEEKLY',
      interval: 2,
      weekdays: ['TUE'],
      end: { type: 'NEVER' },
    });
  });

  it('친구 응답처럼 키가 없으면 규칙은 null이다', () => {
    // Given
    const { repeat: _repeat, ...dto } = createTodoDto({ recurrenceGroupId: 'series-1' });

    // When
    const todo = toTodo(dto);

    // Then
    expect(todo.repeat).toBeNull();
    expect(todo.recurrenceGroupId).toBe('series-1');
  });
});

describe('todo.mapper', () => {
  describe('계약 응답과 앱 스키마', () => {
    it('계약을 통과한 할 일 목록을 매핑하면 앱 목록 스키마를 통과한다', () => {
      // Given
      const dto = todoListEnvelopeSchema.parse(
        createTodoListResponseDto({
          items: [
            createTodoDto({
              scheduledLocalTime: '09:00',
              repeat: { frequency: 'DAILY', end: { type: 'NEVER' } },
              items: [createTodoItemResponseDto({ completed: true })],
              itemStats: { total: 1, completed: 1 },
            }),
            createTodoDto({ id: 2, isAllDay: true, scheduledTime: null, repeat: undefined }),
          ],
          pagination: { hasNext: true, nextCursor: 2, size: 20 },
        }),
      );

      // When
      const result = toTodoListResult(dto);

      // Then
      expect(todoListResultSchema.parse(result)).toEqual(result);
    });

    it('계약을 통과한 달성 기간을 매핑하면 앱 달성 스키마를 통과한다', () => {
      // Given
      const dto = dailyCompletionsRangeResponseSchema.parse(createDailyCompletionsDto());

      // When
      const result = toDailyCompletionsResult(dto);

      // Then
      expect(dailyCompletionsResultSchema.parse(result)).toEqual(result);
    });

    it('계약을 통과한 오늘 요약을 매핑하면 요약 모델 스키마를 통과한다', () => {
      // Given
      const dto = todoSummaryResponseSchema.parse({
        date: '2026-03-08',
        totalTodos: 2,
        completedTodos: 1,
        completionRate: 50,
        isComplete: false,
        currentStreak: 3,
        topTodos: [
          {
            id: 1,
            title: '운동하기',
            completed: true,
            categoryColor: '#B3E5C1',
            scheduledLocalTime: '09:30',
          },
        ],
      });

      // When
      const result = toTodoSummary(dto);

      // Then
      expect(todoSummarySchema.parse(result)).toEqual(result);
    });

    it('계약을 통과한 할 일 상세를 매핑하면 상세 모델 스키마를 통과한다', () => {
      // Given
      const dto = todoDetailsEnvelopeSchema.parse({
        todo: {
          ...createTodoDto({ scheduledLocalTime: '18:00' }),
          nudgeAvailability: { state: 'SENT', availableAt: '2026-03-08T12:00:00.000Z' },
        },
        owner: { id: 'clz7x5p8k0010qz0z8z8z8z8z', name: null, profileImage: null },
        permissions: { canEdit: false, canComment: true, canNudge: true, canThank: true },
        metrics: { viewCount: 4, commentCount: 0 },
      });

      // When
      const result = toTodoDetails(dto);

      // Then
      expect(todoDetailsSchema.parse(result)).toEqual(result);
      expect(result.nudgeAvailability?.state).toBe('SENT');
    });
  });
});

describe('toTodoResourceLimits', () => {
  it('사용량을 다시 계산하지 않고 받은 남은 자리를 카테고리마다 옮긴다', () => {
    // Given
    const dto = createTodoResourceLimitsDto({
      maxPerCategory: 12,
      categories: [{ categoryId: 4, remainingCount: 2 }],
    });

    // When
    const limits = toTodoResourceLimits(dto);

    // Then
    expect(limits).toEqual({ maxPerCategory: 12, categories: [{ id: 4, roomLeft: 2 }] });
  });
});

describe('toCreateTodoRequest', () => {
  it('하루짜리 종일 할 일은 시각·끝 날짜·반복 없이 보낸다', () => {
    // When
    const request = toCreateTodoRequest(createTodoFormValues({ title: '우유 사기' }));

    // Then
    expect(request).toEqual({
      title: '우유 사기',
      categoryId: 1,
      startDate: '2026-03-08',
      isAllDay: true,
      priority: 'NONE',
      reminderMinutes: null,
      visibility: 'PUBLIC',
    });
  });

  it('함께 만들 하위 할 일은 제목만 순서대로 실어 보낸다', () => {
    // When
    const request = toCreateTodoRequest(createTodoFormValues({ title: '장보기' }), [
      '우유',
      '계란',
    ]);

    // Then
    expect(request).toMatchObject({ items: [{ title: '우유' }, { title: '계란' }] });
  });

  it('종일로 바꾼 할 일은 남아 있던 시각을 보내지 않는다', () => {
    // When
    const request = toCreateTodoRequest(
      createTodoFormValues({ scheduledTime: '09:30', isAllDay: true }),
    );

    // Then
    expect(request).not.toHaveProperty('scheduledTime');
  });

  it('여러 날 시간 할 일은 끝 날짜와 벽시계를 보낸다', () => {
    // When
    const request = toCreateTodoRequest(
      createTodoFormValues({
        endDate: createDateKey('2026-03-10'),
        scheduledTime: '09:30',
        isAllDay: false,
      }),
    );

    // Then
    expect(request).toMatchObject({
      startDate: '2026-03-08',
      endDate: '2026-03-10',
      scheduledTime: '09:30',
      isAllDay: false,
    });
  });

  it('반복 할 일은 서버 반복 규칙으로 바꿔 함께 보낸다', () => {
    // When
    const request = toCreateTodoRequest(
      createTodoFormValues({
        repeat: { frequency: 'MONTHLY', monthDay: 15, end: { type: 'NEVER' } },
      }),
    );

    // Then
    expect(request.repeat).toEqual({ frequency: 'MONTHLY', monthDay: 15, end: { type: 'NEVER' } });
    expect(request).not.toHaveProperty('endDate');
  });
});

describe('toTodoFormValues', () => {
  it('수정 폼 날짜는 할 일의 날짜 key 그대로다', () => {
    // Given
    const todo = createParentTodo({
      startDate: createDateKey('2026-11-05'),
      endDate: createDateKey('2026-11-07'),
    });

    // When
    const values = toTodoFormValues(todo, 'America/New_York');

    // Then
    expect([values.startDate, values.endDate]).toEqual(['2026-11-05', '2026-11-07']);
  });

  it('종일이면 수정 폼에 시각이 없다', () => {
    // Given
    const todo = createParentTodo({ localTime: null, isAllDay: true });

    // When
    const values = toTodoFormValues(todo, 'Asia/Seoul');

    // Then
    expect(values.scheduledTime).toBeNull();
  });

  it('서버가 벽시계 칸을 비운 시간 행은 보는 시간대로 계산하고, 칸이 있으면 시간대를 바꿔도 그대로다', () => {
    // Given
    const legacy = createParentTodo({
      localTime: null,
      scheduledAt: toInstant('2026-11-05T01:00:00.000Z'),
      isAllDay: false,
    });
    const floating = createParentTodo({ localTime: '10:00', isAllDay: false });

    // When
    const legacyInSeoul = toTodoFormValues(legacy, 'Asia/Seoul');
    const legacyInNewYork = toTodoFormValues(legacy, 'America/New_York');
    const floatingInNewYork = toTodoFormValues(floating, 'America/New_York');

    // Then
    expect(legacyInSeoul.scheduledTime).toBe('10:00');
    expect(legacyInNewYork.scheduledTime).toBe('20:00');
    expect(floatingInNewYork.scheduledTime).toBe('10:00');
  });
});

const BIWEEKLY_COUNT_REPEAT: TodoRepeat = {
  frequency: 'WEEKLY',
  interval: 2,
  weekdays: ['TUE'],
  end: { type: 'COUNT', count: 10 },
};

describe('toUpdateTodoRequest', () => {
  it('생략은 유지라 옵션이 없으면 범위·규칙 키를 보내지 않는다', () => {
    // When
    const request = toUpdateTodoRequest({ title: '새 제목' }, {});

    // Then
    expect(request).toEqual({ title: '새 제목' });
  });

  it('null은 반복 끝내기라 repeat 키를 null로 보낸다', () => {
    // When
    const request = toUpdateTodoRequest({}, { repeat: null });

    // Then
    expect(request).toEqual({ repeat: null });
  });

  it('규칙 변경은 범위와 함께 계약 모양으로 보낸다', () => {
    // When
    const request = updateTodoSchema.parse(
      toUpdateTodoRequest(
        { title: '새 제목' },
        {
          scope: 'THIS_AND_FOLLOWING',
          repeat: BIWEEKLY_COUNT_REPEAT,
          checklist: [{ title: '준비물' }],
        },
      ),
    );

    // Then
    expect(request).toEqual({
      title: '새 제목',
      scope: 'THIS_AND_FOLLOWING',
      repeat: {
        frequency: 'WEEKLY',
        interval: 2,
        weekdays: ['TUE'],
        end: { type: 'COUNT', count: 10 },
      },
      checklist: [{ title: '준비물' }],
    });
  });
});
