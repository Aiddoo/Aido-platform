import { partition, take } from 'es-toolkit';

import {
  DailyCompletionPolicy,
  type DailyCompletionSummary,
} from '../domains/daily-completion.model';
import { SubTodoPolicy } from '../domains/sub-todo.model';
import type { Todo } from '../domains/todo.model';

/** 카테고리마다 처음 보이는 줄 수. "더 보기"를 누를 때마다 이만큼 더 보인다 */
export const VISIBLE_ROWS_STEP = 20;
/** 다섯 줄까지 넘치는 것은 접지 않는다. 한두 줄을 숨기려고 버튼을 두면 더 번거롭다 */
const VISIBLE_ROWS_SLACK = 5;
/** 화면을 열 때 끝낸 줄이 이만큼 있으면 한 줄로 접는다 */
const MIN_FOLDED_ROWS = 3;
/** 첫 화면을 채우는 줄. 앞에서부터 이만큼은 처음부터 그려 아래 카테고리가 밀리지 않는다 */
const FIRST_SCREEN_ROWS = 24;
/** 첫 화면 아래 카테고리가 처음에 그리는 줄 */
const LATER_GROUP_ROWS = 4;

interface VisibleRows {
  /** 접지 않고 보일 줄 수 */
  rowLimit: number;
  /** 밝힌 할 일까지의 줄 수. 접힌 곳에 생긴 할 일도 보여야 그 줄로 스크롤할 수 있다 */
  revealedRowCount: number;
}

export function getVisibleTodos(
  todos: readonly Todo[],
  { rowLimit, revealedRowCount }: VisibleRows,
): Todo[] {
  const unfoldedRowCount = todos.length <= rowLimit + VISIBLE_ROWS_SLACK ? todos.length : rowLimit;

  return take(todos, Math.max(unfoldedRowCount, revealedRowCount));
}

/** 카테고리마다 처음 그릴 줄 수. 나머지 줄은 첫 화면이 보인 뒤에 이어 그린다 */
export function getInitialRowCounts(rowCounts: readonly number[]): number[] {
  let remainingRows = FIRST_SCREEN_ROWS;

  return rowCounts.map((rowCount) => {
    const initialRowCount = Math.max(Math.min(rowCount, remainingRows), LATER_GROUP_ROWS);
    remainingRows = Math.max(remainingRows - rowCount, 0);
    return initialRowCount;
  });
}

export function getCompletedTodoIds(todos: readonly Todo[]): Set<number> {
  return new Set(todos.filter((todo) => todo.completed).map((todo) => todo.id));
}

/** 불러오는 동안 그 카테고리에 잡아 둘 줄 수. 받은 뒤에 접히는 것까지 세어 아래가 밀리지 않는다 */
export function getLoadingRowCount(
  categoryId: number,
  completion: DailyCompletionSummary | null,
): number {
  const counts =
    completion == null ? null : DailyCompletionPolicy.findCategory(completion, categoryId);
  if (counts == null) {
    return 0;
  }
  const { totalTodos, completedTodos } = counts;
  const activeCount = totalTodos - completedTodos;
  const activeRows =
    activeCount <= VISIBLE_ROWS_STEP + VISIBLE_ROWS_SLACK ? activeCount : VISIBLE_ROWS_STEP + 1;
  const finishedRows = completedTodos < MIN_FOLDED_ROWS ? completedTodos : 1;
  return activeRows + finishedRows;
}

interface TodoGroupRows {
  /** 순서를 옮길 수 있는 위쪽 줄. 방금 끝낸 줄은 내려가기 전까지 여기 있다 */
  activeTodos: Todo[];
  /** 아래로 내려간 끝낸 줄 */
  finishedTodos: Todo[];
}

export function splitFinishedTodos(
  todos: readonly Todo[],
  finishedTodoIds: ReadonlySet<number>,
): TodoGroupRows {
  const [finishedTodos, activeTodos] = partition(todos, (todo) => finishedTodoIds.has(todo.id));
  return { activeTodos, finishedTodos };
}

/** 내려가거나 올라올 줄이 있는지. 모두 끝낸 카테고리는 위아래로 나눌 것이 없어 그대로 둔다 */
export function hasTodosToSettle(
  todos: readonly Todo[],
  finishedTodoIds: ReadonlySet<number>,
): boolean {
  return (
    todos.some((todo) => todo.completed !== finishedTodoIds.has(todo.id)) &&
    !todos.every((todo) => todo.completed)
  );
}

/** 화면을 열 때 이미 끝나 있어 "끝낸 일 n개"로 접을 할 일. 방금 끝낸 줄은 눈앞에서 사라지지 않게 접지 않는다 */
export function getFoldedTodoIds(todosAtOpen: readonly Todo[]): Set<number> {
  const completedIds = getCompletedTodoIds(todosAtOpen);
  return completedIds.size < MIN_FOLDED_ROWS ? new Set() : completedIds;
}

/** 접거나 펴기 전에는 하위 할 일이 있으면 펼친다. 처음 값으로만 두면 나중에 생긴 하위 할 일이 접힌 채 남는다 */
export function isTodoExpanded(
  todo: Todo,
  expandedById: Readonly<Record<number, boolean>>,
): boolean {
  return expandedById[todo.id] ?? SubTodoPolicy.hasSubTodos(todo.subTodos);
}
