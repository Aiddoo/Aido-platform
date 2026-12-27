import type { DateKey } from '@src/shared/date/date-key';
import { groupBy, partition, sumBy, take, uniqBy } from 'es-toolkit';

import {
  type CategoryCompletion,
  type CompletionStatus,
  DailyCompletionPolicy,
  type DailyCompletionSummary,
} from '../domains/daily-completion.model';

/** 칸이 작아 이보다 많은 색은 읽히지 않는다. 넘으면 많은 셋만 제 색으로 두고 나머지를 한 가닥으로 묶는다 */
const MAX_STRAND_COUNT = 4;

export interface CompletionStrand {
  /** 나머지를 묶은 가닥은 카테고리 색이 없다 */
  color: string | null;
  totalTodos: number;
  completedTodos: number;
}

/** 하루의 표시. 색마다 한 가닥이고 감긴 만큼이 끝낸 일, 풀린 만큼이 남은 일이다 */
export interface CompletionMark {
  /** 같은 key면 같은 모양이라 한 번 그린 그림을 함께 쓴다 */
  key: string;
  strands: readonly CompletionStrand[];
  status: CompletionStatus;
}

function getColorKey(category: CategoryCompletion): string {
  return category.color.toLowerCase();
}

/** 색이 같은 카테고리는 눈으로 가를 수 없어 한 가닥으로 합친다. 자리는 먼저 나온 카테고리를 따른다 */
function mergeSameColors(categories: readonly CategoryCompletion[]): CategoryCompletion[] {
  const categoriesByColor = groupBy(categories, getColorKey);

  return uniqBy(categories, getColorKey).map((first) => ({
    ...first,
    ...countTodos(categoriesByColor[getColorKey(first)] ?? []),
  }));
}

function countTodos(categories: readonly CategoryCompletion[]) {
  return {
    totalTodos: sumBy(categories, (category) => category.totalTodos),
    completedTodos: sumBy(categories, (category) => category.completedTodos),
  };
}

function toStrands(completion: DailyCompletionSummary): CompletionStrand[] {
  const { categoryBreakdown: categories } = completion;
  if (categories.length <= MAX_STRAND_COUNT) {
    return categories;
  }
  const largest = new Set(
    take(DailyCompletionPolicy.getCategoriesByTodoCount(completion), MAX_STRAND_COUNT - 1),
  );
  const [shown, rest] = partition(categories, (category) => largest.has(category));

  return [...shown, { color: null, ...countTodos(rest) }];
}

function getMarkKey(strands: readonly CompletionStrand[]): string {
  return strands
    .map(({ color, totalTodos, completedTodos }) => `${color}:${completedTodos}/${totalTodos}`)
    .join('|');
}

/** 할 일이 없는 날은 표시가 없다 */
export function getCompletionMark(completion: DailyCompletionSummary): CompletionMark | null {
  const strands = toStrands({
    ...completion,
    categoryBreakdown: mergeSameColors(completion.categoryBreakdown),
  });
  if (strands.length === 0) {
    return null;
  }

  return {
    key: getMarkKey(strands),
    strands,
    status: DailyCompletionPolicy.getStatus(completion),
  };
}

/** 한 쪽이 그리는 고른 날의 모습 */
export interface ShownDay {
  dateKey: DateKey;
  /** 그날의 표시. 할 일이 없거나 이 쪽의 날이 아니면 없다 */
  markKey: string | undefined;
  /** 그 쪽의 완료 기록을 받았는지 */
  isLoaded: boolean;
}

/** 보고 있던 날의 표시가 바뀌었을 때만 감는다. 처음 받은 때와 날짜를 옮긴 때, 표시가 사라진 때에는 감지 않는다 */
export function shouldWind(previous: ShownDay, current: ShownDay): boolean {
  const isSameDay = previous.dateKey === current.dateKey;
  const isAlreadyShown = previous.isLoaded && current.isLoaded;

  return (
    isSameDay && isAlreadyShown && current.markKey != null && previous.markKey !== current.markKey
  );
}
