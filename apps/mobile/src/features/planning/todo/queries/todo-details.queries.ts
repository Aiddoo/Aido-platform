import type { DateKey } from '@src/shared/date/date-key';

import { type TodoDetails, TodoDetailsPolicy } from '../domains/todo-details.model';
import type { TodoListResult } from '../domains/todo-list.model';
import { TodoPolicy } from '../domains/todo.model';
import { getOptimisticListDate } from './todo-cache';

// 상세 화면의 조각마다 자기 몫만 고른다. 고른 값이 그대로면 체크·댓글 수처럼 다른 값이 바뀌어도 그 조각은 다시 그려지지 않는다

/** 친구의 할 일이면 그 사람, 내 할 일이면 null. 수정 권한이 있으면 내 할 일이다 */
export function selectFriendOwner({ owner, permissions }: TodoDetails) {
  return permissions.canEdit ? null : owner;
}

export function createSelectTitle(todayKey: DateKey) {
  return ({ todo, permissions }: TodoDetails) => ({
    text: todo.title,
    isCompleted: todo.completed,
    color: todo.category.color,
    priority: todo.priority,
    listDate: getOptimisticListDate(todo, todayKey),
    canEdit: permissions.canEdit,
  });
}

interface SelectFactsOptions {
  todayKey: DateKey;
  timezone: string;
  isPushOff: boolean;
}

export function createSelectFacts({ todayKey, timezone, isPushOff }: SelectFactsOptions) {
  return ({ todo, permissions }: TodoDetails) => ({
    category: todo.category,
    period: { startDate: todo.startDate, endDate: todo.endDate },
    localTime: TodoPolicy.findLocalTime(todo, timezone),
    // 내 기기의 알림 설정은 친구의 할 일과 무관하다
    isReminderSilent: permissions.canEdit && TodoPolicy.isReminderSilent(todo, isPushOff),
    isRepeating: TodoPolicy.isRecurringTodo(todo),
    priority: todo.priority,
    isPrivate: TodoPolicy.isPrivateTodo(todo),
    listDate: getOptimisticListDate(todo, todayKey),
    canEdit: permissions.canEdit,
  });
}

/** 상세 응답에는 반복 규칙이 없어 시작일 목록에서 읽는다 */
export function createSelectRepeat(todoId: number) {
  return ({ todos }: TodoListResult) => todos.find((todo) => todo.id === todoId)?.repeat ?? null;
}

export function createSelectSubTodos(todayKey: DateKey) {
  return ({ todo, permissions }: TodoDetails) => ({
    subTodos: todo.subTodos,
    color: todo.category.color,
    listDate: getOptimisticListDate(todo, todayKey),
    canEdit: permissions.canEdit,
  });
}

export function selectViewCount({ metrics }: TodoDetails) {
  return metrics.viewCount;
}

/** 내 할 일이면 null. 콕 찌를 수 있는지와 이미 보냈는지는 서버가 정한다 */
export function selectNudgeTarget({ todo, owner, nudgeAvailability }: TodoDetails) {
  return nudgeAvailability == null ? null : { owner, title: todo.title, nudgeAvailability };
}

/** 신고하거나 차단할 할 일 주인. 내 할 일이면 null */
export function selectReportTarget(details: TodoDetails) {
  return TodoDetailsPolicy.canReport(details) ? details.owner : null;
}

export function selectCommentCount({ metrics }: TodoDetails) {
  return metrics.commentCount;
}

export function selectCanComment({ permissions }: TodoDetails) {
  return permissions.canComment;
}

/** 내 할 일의 메뉴를 열 때 넘길 날짜. 친구의 할 일이면 null */
export function createSelectOwnListDate(todayKey: DateKey) {
  return ({ todo, permissions }: TodoDetails) =>
    permissions.canEdit ? getOptimisticListDate(todo, todayKey) : null;
}
