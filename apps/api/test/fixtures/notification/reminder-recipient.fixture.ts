import type { TodoDayAgenda } from "#api/modules/notification/reminders/domain/daily-reminder.domain-service";

/** 할 일이 없는 날 */
export function createTodoDayAgendaFixture(overrides: Partial<TodoDayAgenda> = {}): TodoDayAgenda {
  return { totalCount: 0, openCount: 0, nextTimed: null, firstOpenTitle: null, ...overrides };
}
