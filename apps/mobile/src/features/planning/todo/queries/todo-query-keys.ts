import { type InfiniteData, queryOptions } from '@tanstack/react-query';

import type { DailyCompletionsResult } from '../domains/daily-completion.model';
import type { FriendTodoListResult } from '../domains/friend-todo.model';
import type { TodoDetails } from '../domains/todo-details.model';
import type { TodoListResult } from '../domains/todo-list.model';
import type { TodoOverview } from '../domains/todo-overview.model';
import type { TodoResourceLimit } from '../domains/todo-resource-limit.model';
import type { TodoSearch, TodoSearchPage } from '../domains/todo-search.model';
import type { TodoSummary } from '../domains/todo-summary.model';

export const TODO_QUERY_KEYS = {
  all: ['todo'] as const,

  completions: () => [...TODO_QUERY_KEYS.all, 'completion'] as const,
  // 위젯 요약·존재 여부와 데이터 모양이 달라 낙관적 갱신이 이 묶음만 고르도록 따로 둔다
  completionMonths: () => [...TODO_QUERY_KEYS.completions(), 'month'] as const,
  completionsByMonth: ({ month }: { month: string }) =>
    queryOptions<DailyCompletionsResult>({
      queryKey: [...TODO_QUERY_KEYS.completionMonths(), { month }],
    }).queryKey,
  // completionMonths() 아래에 두면 기기에 저장하는 묶음에 든다
  completionYears: () => [...TODO_QUERY_KEYS.completions(), 'year'] as const,
  completionsByYear: ({ year }: { year: string }) =>
    queryOptions<DailyCompletionsResult>({
      queryKey: [...TODO_QUERY_KEYS.completionYears(), { year }],
    }).queryKey,

  // 홈 위젯 요약. completions() 하위라 토글·생성·삭제의 invalidation을 그대로 상속한다
  widgetSummary: () => [...TODO_QUERY_KEYS.completions(), 'widget-summary'] as const,
  widgetSummaryByDate: ({ date, userId }: { date: string; userId: string | null }) =>
    queryOptions<TodoSummary>({
      queryKey: [...TODO_QUERY_KEYS.widgetSummary(), { date, userId }],
    }).queryKey,

  // 할 일·완료한 할 일·진행 중 반복이 있는지(시작 체크리스트, 3개월 안내) — completions() 하위라 생성·토글·삭제 invalidation을 상속한다
  overview: () =>
    queryOptions<TodoOverview>({ queryKey: [...TODO_QUERY_KEYS.completions(), 'overview'] })
      .queryKey,

  // 카테고리마다 남은 자리(캘린더 가져오기의 넣을 곳). completions() 하위라 넓은 할 일 무효화(가져오기 완료 등)를 상속한다
  resourceLimit: ({ categoryId }: { categoryId: number | null }) =>
    queryOptions<TodoResourceLimit>({
      queryKey: [...TODO_QUERY_KEYS.completions(), 'resource-limit', { categoryId }],
    }).queryKey,

  // 날짜 목록(lists)과 따로 둬 할 일 쓰기의 날짜별 무효화·낙관적 갱신이 이 범위를 건드리지 않는다
  upcomingList: ({ startDate, endDate }: { startDate: string; endDate: string }) =>
    queryOptions<TodoListResult>({
      queryKey: [...TODO_QUERY_KEYS.all, 'upcoming', { startDate, endDate }],
    }).queryKey,

  lists: () => [...TODO_QUERY_KEYS.all, 'list'] as const,
  listByDate: ({ date }: { date: string }) =>
    queryOptions<TodoListResult>({ queryKey: [...TODO_QUERY_KEYS.lists(), { date }] }).queryKey,

  // 검색어와 순서마다 한 목록이다. 날짜 목록과 데이터 모양이 달라 묶음을 따로 둔다
  searches: () => [...TODO_QUERY_KEYS.all, 'search'] as const,
  search: ({ term, sort }: TodoSearch) =>
    queryOptions<InfiniteData<TodoSearchPage, number | undefined>>({
      queryKey: [...TODO_QUERY_KEYS.searches(), { term, sort }],
    }).queryKey,

  friendLists: () => [...TODO_QUERY_KEYS.all, 'friend'] as const,
  friendListByDate: ({ userId, date }: { userId: string; date: string }) =>
    queryOptions<FriendTodoListResult>({
      queryKey: [...TODO_QUERY_KEYS.friendLists(), { userId, date }],
    }).queryKey,

  friendCompletionsByRange: ({
    userId,
    startDate,
    endDate,
  }: {
    userId: string;
    startDate: string;
    endDate: string;
  }) =>
    queryOptions<DailyCompletionsResult>({
      queryKey: [...TODO_QUERY_KEYS.friendLists(), 'completion', { userId, startDate, endDate }],
    }).queryKey,

  // 할 일 상세 화면 (댓글 캐시는 todo-comment feature가 자기 키로 소유한다)
  pages: () => [...TODO_QUERY_KEYS.all, 'page'] as const,
  page: ({ todoId }: { todoId: number }) => [...TODO_QUERY_KEYS.pages(), { todoId }] as const,
  detail: ({ todoId }: { todoId: number }) =>
    queryOptions<TodoDetails>({ queryKey: [...TODO_QUERY_KEYS.page({ todoId }), 'details'] })
      .queryKey,
} as const;
