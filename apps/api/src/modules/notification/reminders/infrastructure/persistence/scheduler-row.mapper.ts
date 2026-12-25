import type { TodoDayAgenda } from "../../domain/daily-reminder.domain-service.js";

// 구간 안 할 일마다 완료 여부 하나를 읽은 모양으로 바꾼다
export function toTodoCompletions(
  completions: readonly boolean[],
): Array<{ readonly completed: boolean }> {
  return completions.map((completed) => ({ completed }));
}

// lateral 하위 질의 todoDayAgendaOf의 행을 바꾼다
export function toTodoDayAgenda(row: {
  readonly totalCount: number;
  readonly openCount: number;
  readonly nextTimedTitle: string | null;
  readonly nextTimedLocalTime: string | null;
  readonly firstOpenTitle: string | null;
}): TodoDayAgenda {
  const { totalCount, openCount, nextTimedTitle, nextTimedLocalTime, firstOpenTitle } = row;
  return {
    totalCount,
    openCount,
    nextTimed:
      nextTimedTitle == null || nextTimedLocalTime == null
        ? null
        : { title: nextTimedTitle, localTime: nextTimedLocalTime },
    firstOpenTitle,
  };
}
