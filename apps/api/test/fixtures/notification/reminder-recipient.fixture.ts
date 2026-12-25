import type {
  EveningReminderUserReadModel,
  LunchNudgeUserReadModel,
  MorningReminderUserReadModel,
} from "#api/modules/notification/reminders/application/read-models/scheduler.read-model";
import type { TodoDayAgenda } from "#api/modules/notification/reminders/domain/daily-reminder.domain-service";

/** 할 일이 없는 날 */
export function createTodoDayAgendaFixture(overrides: Partial<TodoDayAgenda> = {}): TodoDayAgenda {
  return { totalCount: 0, openCount: 0, nextTimed: null, firstOpenTitle: null, ...overrides };
}

/** 오래전에 가입해 서울 2024-01-15 낮에 앱을 쓴 사람. 2024-01-16에는 쓰는 중 1일째다 */
export function createReminderRecipientFixture(
  overrides: Partial<LunchNudgeUserReadModel> = {},
): LunchNudgeUserReadModel {
  return {
    id: "user-1",
    createdAt: Temporal.Instant.from("2023-01-01T00:00:00Z"),
    lastActiveAt: Temporal.Instant.from("2024-01-15T03:00:00Z"),
    timezone: "Asia/Seoul",
    ...overrides,
  };
}

/** 오늘 끝내지 않은 시각 없는 할 일이 셋 있는 아침 대상 */
export function createMorningReminderUserFixture(
  overrides: Partial<MorningReminderUserReadModel> = {},
): MorningReminderUserReadModel {
  return {
    ...createReminderRecipientFixture(),
    preference: { locale: "ko", timeFormat: "TWELVE_HOUR" },
    today: createTodoDayAgendaFixture({
      totalCount: 3,
      openCount: 3,
      firstOpenTitle: "한강 산책",
    }),
    leftoverCount: 0,
    ...overrides,
  };
}

/** 오늘 셋 가운데 둘이 남았고 연속 기록이 없는 저녁 대상 */
export function createEveningReminderUserFixture({
  preference,
  ...overrides
}: Omit<Partial<EveningReminderUserReadModel>, "preference"> & {
  readonly preference?: Partial<EveningReminderUserReadModel["preference"]>;
} = {}): EveningReminderUserReadModel {
  return {
    ...createReminderRecipientFixture(),
    preference: {
      locale: "ko",
      timeFormat: "TWELVE_HOUR",
      currentStreak: 0,
      lastCompletedDate: null,
      ...preference,
    },
    today: createTodoDayAgendaFixture({
      totalCount: 3,
      openCount: 2,
      firstOpenTitle: "한강 산책",
    }),
    tomorrow: createTodoDayAgendaFixture(),
    ...overrides,
  };
}
