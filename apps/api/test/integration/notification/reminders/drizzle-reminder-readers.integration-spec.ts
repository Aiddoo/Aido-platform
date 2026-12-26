import { eq } from "drizzle-orm";
import { omit } from "es-toolkit";

import type { RecipientPage } from "#api/modules/notification/reminders/application/ports/recipient-page.port";
import { InMemoryCacheStore } from "#api/platform/cache/adapters/in-memory-cache.store";
import {
  todo,
  todoCategory,
  user as userTable,
  userLocation,
  userPreference,
  userProfile,
} from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { describeSchedulerPreferenceReaderContract } from "#test/contracts/notification/scheduler-preference-reader.contract";
import {
  describeWeeklyAchievementStatsReaderContract,
  type WeeklyStatsUserSeed,
} from "#test/contracts/notification/weekly-achievement-stats-reader.contract";
import { DateClock } from "#test/doubles/platform/date-clock";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import { createSchedulerReaders } from "#test/integration/helpers/scheduler-readers";
import { createDatabaseTransactionFixture } from "#test/setup/database-context";
import { suppressLogger } from "#test/setup/suppress-logger";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const WHOLE_PAGE: RecipientPage = { afterUserId: null, limit: 100 };
/** 마지막 활동으로 거르지 않는 조회에 쓴다 */
const ANY_LAST_USE = {
  since: Temporal.Instant.from("2000-01-01T00:00:00Z"),
  until: Temporal.Instant.from("2100-01-01T00:00:00Z"),
};

describe("리마인더 Drizzle reader 주간 달성 집계·설정 조회 (실제 PostgreSQL)", () => {
  const database = new TestDatabase();
  let client: TestDatabaseClient;
  let sequence = 0;

  beforeAll(async () => {
    client = await database.start();
  });

  beforeEach(async () => {
    suppressLogger();
    await database.cleanup();
  });

  afterAll(async () => {
    await database.stop();
  });

  // 활성 시간대는 캐시를 거치므로 계약 사례마다 새 캐시로 만든다
  function createReader(): ReturnType<typeof createSchedulerReaders> {
    return createSchedulerReaders({
      transactionHost: createDatabaseTransactionFixture(client).transactionHost,
      cache: new InMemoryCacheStore({ defaultTtlMs: 60_000, maxItems: 10 }),
      clock: new DateClock(),
    });
  }

  async function insertUser(
    seed: Pick<WeeklyStatsUserSeed, "plan" | "lastSeenAppVersion"> = {},
  ): Promise<string> {
    sequence += 1;
    const user = createUserRowFixture({
      id: createEntityId(),
      email: `scheduler-${sequence}@example.com`,
      userTag: `SCHED${String(sequence).padStart(3, "0")}`,
      role: seed.plan === "ADMIN" ? "ADMIN" : "USER",
      subscriptionStatus: seed.plan === "PREMIUM" ? "ACTIVE" : "FREE",
      lastSeenAppVersion: seed.lastSeenAppVersion,
    });
    await client.insert(userTable).values(user);
    return user.id;
  }

  async function givenWeeklyStatsUser(seed: WeeklyStatsUserSeed): Promise<string> {
    const userId = await insertUser(seed);
    await client.insert(userPreference).values({ userId, timezone: seed.timezone });
    const [category] = await client
      .insert(todoCategory)
      .values(omit(createTodoCategoryRowFixture({ userId, sortOrder: 0 }), ["id"]))
      .returning();
    for (const span of seed.todos ?? []) {
      await client.insert(todo).values({
        ...omit(createTodoRowFixture({ userId, categoryId: category?.id ?? 0 }), ["id"]),
        startDate: Temporal.PlainDate.from(span.start),
        endDate: span.end == null ? null : Temporal.PlainDate.from(span.end),
        completed: span.completed ?? false,
      });
    }
    return userId;
  }

  describe("재유입 대상 조회", () => {
    const TODAY = Temporal.PlainDate.from("2026-11-10");
    const TOMORROW = TODAY.add({ days: 1 });
    const today = TODAY.toString();

    async function givenReEngagementUser(seed: {
      readonly timezone: string;
      readonly lastActiveAt?: string;
      readonly createdAt?: string;
      readonly currentStreak?: number;
      readonly profileName?: string | null;
      readonly todos?: readonly { readonly start: string; readonly completed?: boolean }[];
    }): Promise<string> {
      const userId = await givenWeeklyStatsUser({
        timezone: seed.timezone,
        todos: (seed.todos ?? []).map((span) => ({ ...span, end: null })),
      });
      if (seed.lastActiveAt != null) {
        await client
          .update(userTable)
          .set({ lastActiveAt: Temporal.Instant.from(seed.lastActiveAt) })
          .where(eq(userTable.id, userId));
      }
      if (seed.createdAt != null) {
        await client
          .update(userTable)
          .set({ createdAt: Temporal.Instant.from(seed.createdAt) })
          .where(eq(userTable.id, userId));
      }
      if (seed.currentStreak != null) {
        await client
          .update(userPreference)
          .set({ currentStreak: seed.currentStreak })
          .where(eq(userPreference.userId, userId));
      }
      if (seed.profileName !== undefined) {
        await client.insert(userProfile).values({ userId, name: seed.profileName });
      }
      return userId;
    }

    it("윈백 대상은 마지막 활동(앱을 연 적이 없으면 가입)이 구간 안인 시간대 묶음의 사람이다", async () => {
      // Given
      const inside = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        lastActiveAt: "2026-11-01T00:00:00Z",
      });
      const neverOpened = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        createdAt: "2026-11-06T23:59:59Z",
      });
      // 앱을 연 사람은 가입 시각이 범위 안이어도 마지막 활동으로만 고른다
      await givenReEngagementUser({
        timezone: "Asia/Seoul",
        createdAt: "2026-11-03T00:00:00Z",
        lastActiveAt: "2026-11-07T00:00:00Z",
      });
      await givenReEngagementUser({
        timezone: "America/New_York",
        lastActiveAt: "2026-11-01T00:00:00Z",
      });

      // When
      const users = await createReader().reEngagement.listWinbackUsers(
        {
          timezones: ["Asia/Seoul"],
          lastUse: {
            since: Temporal.Instant.from("2026-11-01T00:00:00Z"),
            until: Temporal.Instant.from("2026-11-07T00:00:00Z"),
          },
        },
        WHOLE_PAGE,
      );

      // Then
      expect(users).toHaveLength(2);
      expect(users).toEqual(
        expect.arrayContaining([
          {
            id: inside,
            lastActiveAt: Temporal.Instant.from("2026-11-01T00:00:00Z"),
            createdAt: expect.any(Temporal.Instant),
            timezone: "Asia/Seoul",
          },
          {
            id: neverOpened,
            lastActiveAt: null,
            createdAt: Temporal.Instant.from("2026-11-06T23:59:59Z"),
            timezone: "Asia/Seoul",
          },
        ]),
      );
    });

    it("연속 기록 위기 대상은 3일 이상 이어 왔고 오늘 끝내지 않은 할 일이 있는 사람이다", async () => {
      // Given
      const atRisk = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        currentStreak: 5,
        todos: [{ start: today }, { start: today, completed: true }],
      });
      await givenReEngagementUser({
        timezone: "Asia/Seoul",
        currentStreak: 2,
        todos: [{ start: today }],
      });
      await givenReEngagementUser({
        timezone: "Asia/Seoul",
        currentStreak: 5,
        todos: [{ start: today, completed: true }],
      });

      // When
      const users = await createReader().reEngagement.listStreakAtRiskUsers(
        {
          timezones: ["Asia/Seoul"],
          today: TODAY,
          tomorrow: TOMORROW,
        },
        WHOLE_PAGE,
      );

      // Then
      expect(users).toHaveLength(1);
      expect(users[0]).toMatchObject({
        id: atRisk,
        preference: { currentStreak: 5, lastCompletedDate: null, locale: "ko" },
      });
      expect(users[0]?.todos.map(({ completed }) => completed).toSorted()).toEqual([false, true]);
    });

    it("소셜 다이제스트 후보는 받은 사람 중 오늘 끝내지 않은 할 일이 있는 사람이다", async () => {
      // Given
      const candidate = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        todos: [{ start: today }],
      });
      const done = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        todos: [{ start: today, completed: true }],
      });
      const notRecipient = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        todos: [{ start: today }],
      });

      // When
      const users = await createReader().reEngagement.listSocialDigestCandidates({
        timezones: ["Asia/Seoul"],
        today: TODAY,
        tomorrow: TOMORROW,
        recipientUserIds: [UserId.reconstitute(candidate), UserId.reconstitute(done)],
      });

      // Then
      expect(users).toEqual([{ id: candidate, todos: [{ completed: false }] }]);
      expect(users.map(({ id }) => id)).not.toContain(notRecipient);
    });

    it("오늘 할 일이 있는 친구는 프로필 이름(없으면 null)과 오늘 할 일 완료 여부를 준다", async () => {
      // Given
      const named = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        profileName: "친구",
        todos: [{ start: today, completed: true }],
      });
      const withoutProfile = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        todos: [{ start: today }],
      });
      const idle = await givenReEngagementUser({ timezone: "Asia/Seoul", profileName: "쉼" });

      // When
      const friends = await createReader().reEngagement.listFriendsWithTodayTodos({
        friendIds: [
          UserId.reconstitute(named),
          UserId.reconstitute(withoutProfile),
          UserId.reconstitute(idle),
        ],
        today: TODAY,
        tomorrow: TOMORROW,
      });

      // Then
      expect(friends.toSorted((left, right) => left.id.localeCompare(right.id))).toEqual(
        [
          { id: named, profile: { name: "친구" }, todos: [{ completed: true }] },
          { id: withoutProfile, profile: null, todos: [{ completed: false }] },
        ].toSorted((left, right) => left.id.localeCompare(right.id)),
      );
    });

    it("적은 할 일과 끝낸 할 일 수를 사람마다 한 행으로 주고 적은 적이 없는 사람은 뺀다", async () => {
      // Given
      const busy = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        todos: [
          { start: today, completed: true },
          { start: "2026-11-01", completed: true },
          { start: today },
        ],
      });
      const idle = await givenReEngagementUser({ timezone: "Asia/Seoul" });

      // When
      const progress = await createReader().reEngagement.listTodoProgress([
        UserId.reconstitute(busy),
        UserId.reconstitute(idle),
      ]);

      // Then
      expect(progress).toEqual([{ userId: busy, todoCount: 3, completedCount: 2 }]);
    });
  });

  describe("아침·저녁 알림의 재료", () => {
    const TODAY = Temporal.PlainDate.from("2026-11-10");
    const daily = {
      timezones: ["Asia/Seoul"],
      today: TODAY,
      tomorrow: TODAY.add({ days: 1 }),
      localTime: "08:00",
      lastUse: ANY_LAST_USE,
    };

    interface DayTodoSeed {
      readonly title: string;
      readonly start: string;
      readonly end?: string;
      readonly time?: string;
      readonly completed?: boolean;
    }

    async function givenUserWithDayTodos(todos: readonly DayTodoSeed[]): Promise<void> {
      const userId = await insertUser();
      await client.insert(userPreference).values({ userId, timezone: "Asia/Seoul" });
      const [category] = await client
        .insert(todoCategory)
        .values(omit(createTodoCategoryRowFixture({ userId, sortOrder: 0 }), ["id"]))
        .returning();
      for (const [sortOrder, seed] of todos.entries()) {
        await client.insert(todo).values({
          ...omit(createTodoRowFixture({ userId, categoryId: category?.id ?? 0, sortOrder }), [
            "id",
          ]),
          title: seed.title,
          startDate: Temporal.PlainDate.from(seed.start),
          endDate: seed.end == null ? null : Temporal.PlainDate.from(seed.end),
          scheduledLocalTime: seed.time ?? null,
          isAllDay: seed.time == null,
          completed: seed.completed ?? false,
        });
      }
    }

    it("아침은 걸친 할 일을 세고, 아직 오지 않은 첫 일정과 어제가 마지막이던 남은 일을 준다", async () => {
      // Given
      await givenUserWithDayTodos([
        { title: "이미 지난 아침 일정", start: "2026-11-10", time: "07:00" },
        { title: "점심 약속", start: "2026-11-10", time: "12:30" },
        { title: "이른 회의", start: "2026-11-10", time: "09:00" },
        { title: "끝낸 일정", start: "2026-11-10", time: "08:30", completed: true },
        { title: "걸친 여행", start: "2026-11-09", end: "2026-11-11" },
        { title: "어제 못 한 일", start: "2026-11-09" },
        { title: "어제 끝난 여러 날 일", start: "2026-11-07", end: "2026-11-09" },
        { title: "어제 끝낸 일", start: "2026-11-09", completed: true },
      ]);

      // When
      const users = await createReader().scheduledReminder.listFreeMorningReminderUsers(
        daily,
        WHOLE_PAGE,
      );

      // Then
      expect(users).toHaveLength(1);
      expect(users[0]).toMatchObject({
        preference: { locale: "ko", timeFormat: "TWELVE_HOUR" },
        today: {
          totalCount: 5,
          openCount: 4,
          nextTimed: { title: "이른 회의", localTime: "09:00" },
          firstOpenTitle: "걸친 여행",
        },
        leftoverCount: 2,
      });
    });

    it("저녁은 오늘과 내일을 따로 요약하고 내일은 첫 시각부터 고르며, 오늘 할 일이 없는 사람은 뺀다", async () => {
      // Given
      await givenUserWithDayTodos([
        { title: "오늘 끝낸 일", start: "2026-11-10", completed: true },
        { title: "내일 새벽 운동", start: "2026-11-11", time: "06:00" },
        { title: "내일 장보기", start: "2026-11-11" },
      ]);
      await givenUserWithDayTodos([{ title: "내일만 있는 일", start: "2026-11-11" }]);

      // When
      const users = await createReader().scheduledReminder.listFreeEveningReminderUsers(
        { ...daily, localTime: "19:00" },
        WHOLE_PAGE,
      );

      // Then
      expect(users).toHaveLength(1);
      expect(users[0]).toMatchObject({
        today: { totalCount: 1, openCount: 0, nextTimed: null, firstOpenTitle: null },
        tomorrow: {
          totalCount: 2,
          openCount: 2,
          nextTimed: { title: "내일 새벽 운동", localTime: "06:00" },
          firstOpenTitle: "내일 장보기",
        },
      });
    });
  });

  describe("같은 현지 시각 시간대 묶음 조회", () => {
    const TODAY = Temporal.PlainDate.from("2026-11-10");
    const TOMORROW = TODAY.add({ days: 1 });
    const GROUP = ["Asia/Seoul", "Asia/Tokyo"] as const;

    // 묶음 시간대 사용자 둘과 밖의 사용자 하나. 오늘 할 일은 사용자마다 개수를 달리 둔다
    async function givenUsersAcrossTimezones() {
      const seeds = [
        { timezone: "Asia/Seoul", plan: "PREMIUM", todayTodos: 2 },
        { timezone: "Asia/Tokyo", plan: "PREMIUM", todayTodos: 1 },
        { timezone: "America/New_York", plan: "PREMIUM", todayTodos: 3 },
        { timezone: "Asia/Seoul", plan: "FREE", todayTodos: 0 },
        { timezone: "Asia/Tokyo", plan: "FREE", todayTodos: 1 },
      ] as const;
      const ids: string[] = [];
      for (const seed of seeds) {
        const userId = await insertUser({ plan: seed.plan });
        await client.insert(userPreference).values({
          userId,
          timezone: seed.timezone,
          weatherMorningHour: 8,
          weatherMorningMinute: 0,
        });
        await client.insert(userLocation).values({
          userId,
          latitude: 37.5,
          longitude: 127,
          updatedAt: Temporal.Now.instant(),
        });
        const [category] = await client
          .insert(todoCategory)
          .values(omit(createTodoCategoryRowFixture({ userId, sortOrder: 0 }), ["id"]))
          .returning();
        for (let index = 0; index < seed.todayTodos; index += 1) {
          await client.insert(todo).values({
            ...omit(createTodoRowFixture({ userId, categoryId: category?.id ?? 0 }), ["id"]),
            startDate: TODAY,
            endDate: null,
          });
        }
        ids.push(userId);
      }
      return ids;
    }

    const byId = <TRow extends { readonly id: string }>(rows: readonly TRow[]) =>
      rows.toSorted((left, right) => left.id.localeCompare(right.id));

    it("시간대 목록을 in으로 한 번 읽은 결과는 시간대마다 읽은 결과의 합과 같다", async () => {
      // Given
      await givenUsersAcrossTimezones();
      const reader = createReader();
      const reads = {
        premiumMorning: (timezones: readonly string[]) =>
          reader.scheduledReminder.listPremiumMorningReminderUsers(
            {
              timezones,
              times: [{ hour: 8, minute: 0 }],
              today: TODAY,
              tomorrow: TOMORROW,
              localTime: "08:00",
              lastUse: ANY_LAST_USE,
            },
            WHOLE_PAGE,
          ),
        freeMorning: (timezones: readonly string[]) =>
          reader.scheduledReminder.listFreeMorningReminderUsers(
            {
              timezones,
              today: TODAY,
              tomorrow: TOMORROW,
              localTime: "08:00",
              lastUse: ANY_LAST_USE,
            },
            WHOLE_PAGE,
          ),
        premiumEvening: (timezones: readonly string[]) =>
          reader.scheduledReminder.listPremiumEveningReminderUsers(
            {
              timezones,
              times: [{ hour: 19, minute: 0 }],
              today: TODAY,
              tomorrow: TOMORROW,
              localTime: "08:00",
              lastUse: ANY_LAST_USE,
            },
            WHOLE_PAGE,
          ),
        lunchNudge: (timezones: readonly string[]) =>
          reader.scheduledReminder.listLunchNudgeUsers(
            {
              timezones,
              today: TODAY,
              tomorrow: TOMORROW,
              lastUse: ANY_LAST_USE,
            },
            WHOLE_PAGE,
          ),
        weatherMorning: (timezones: readonly string[]) =>
          reader.weatherReminder.listWeatherMorningUsersWithLocation(
            {
              timezones,
              times: [{ hour: 8, minute: 0 }],
              lastUse: ANY_LAST_USE,
            },
            WHOLE_PAGE,
          ),
        activeUsers: (timezones: readonly string[]) =>
          reader.reEngagement.listActiveUsersInTimezones(timezones, WHOLE_PAGE),
      };

      for (const [name, read] of Object.entries(reads)) {
        // When
        const grouped = await read(GROUP);
        const perTimezone = (await Promise.all(GROUP.map((timezone) => read([timezone])))).flat();

        // Then
        expect(byId(grouped), name).toEqual(byId(perTimezone));
        expect(grouped.length, name).toBeGreaterThan(0);
      }
    });

    it("행마다 사용자 자신의 시간대와 오늘 할 일 수를 싣는다", async () => {
      // Given
      const [seoul, tokyo] = await givenUsersAcrossTimezones();
      const reader = createReader();

      // When
      const morning = await reader.scheduledReminder.listPremiumMorningReminderUsers(
        {
          timezones: GROUP,
          times: [{ hour: 8, minute: 0 }],
          today: TODAY,
          tomorrow: TOMORROW,
          localTime: "08:00",
          lastUse: ANY_LAST_USE,
        },
        WHOLE_PAGE,
      );
      const evening = await reader.scheduledReminder.listPremiumEveningReminderUsers(
        {
          timezones: GROUP,
          times: [{ hour: 19, minute: 0 }],
          today: TODAY,
          tomorrow: TOMORROW,
          localTime: "08:00",
          lastUse: ANY_LAST_USE,
        },
        WHOLE_PAGE,
      );
      const weather = await reader.weatherReminder.listWeatherMorningUsersWithLocation(
        {
          timezones: GROUP,
          times: [{ hour: 8, minute: 0 }],
          lastUse: ANY_LAST_USE,
        },
        WHOLE_PAGE,
      );

      // Then
      expect(byId(morning).map(({ id, today }) => [id, today.totalCount])).toEqual(
        byId([
          { id: seoul ?? "", totalCount: 2 },
          { id: tokyo ?? "", totalCount: 1 },
        ]).map(({ id, totalCount }) => [id, totalCount]),
      );
      expect(byId(evening).map(({ id, timezone }) => [id, timezone])).toEqual(
        byId([
          { id: seoul ?? "", timezone: "Asia/Seoul" },
          { id: tokyo ?? "", timezone: "Asia/Tokyo" },
        ]).map(({ id, timezone }) => [id, timezone]),
      );
      expect(new Set(weather.map(({ timezone }) => timezone))).toEqual(new Set(GROUP));
    });
  });

  describe("대상을 사용자 ID 순으로 나눠 읽기", () => {
    const TODAY = Temporal.PlainDate.from("2026-11-10");
    const TOMORROW = TODAY.add({ days: 1 });
    const TIMEZONES = ["Asia/Seoul"] as const;
    const LAST_ACTIVE_AT = Temporal.Instant.from("2026-11-01T00:00:00Z");

    interface RecipientSeed {
      readonly plan: "FREE" | "PREMIUM";
      readonly located: boolean;
    }

    // 모든 조회에 걸리는 사용자다. 오늘 끝내지 않은 할 일이 있고 연속 기록 5일, 마지막 활동은 9일 전이다
    async function givenRecipient(seed: RecipientSeed): Promise<string> {
      const userId = await givenWeeklyStatsUser({
        timezone: TIMEZONES[0],
        plan: seed.plan,
        todos: [{ start: TODAY.toString(), end: null }],
      });
      await client
        .update(userTable)
        .set({ lastActiveAt: LAST_ACTIVE_AT })
        .where(eq(userTable.id, userId));
      await client
        .update(userPreference)
        .set({
          currentStreak: 5,
          weatherMorningEnabled: true,
          weatherMorningHour: 8,
          weatherMorningMinute: 0,
          weatherEveningEnabled: true,
          weatherEveningHour: 19,
          weatherEveningMinute: 0,
        })
        .where(eq(userPreference.userId, userId));
      if (seed.located) {
        await client.insert(userLocation).values({
          userId,
          latitude: 37.5,
          longitude: 127,
          updatedAt: Temporal.Now.instant(),
        });
      }
      return userId;
    }

    type Readers = ReturnType<typeof createSchedulerReaders>;
    type ReadIds = (reader: Readers, page: RecipientPage) => Promise<string[]>;

    const today = { timezones: TIMEZONES, today: TODAY, tomorrow: TOMORROW };
    const daily = { ...today, localTime: "08:00", lastUse: ANY_LAST_USE };
    const period = { timezones: TIMEZONES, periodStart: TODAY, periodEnd: TOMORROW };
    const morning = [{ hour: 8, minute: 0 }];
    const evening = [{ hour: 19, minute: 0 }];
    const idsOf = (rows: readonly { readonly id: string }[]) => rows.map(({ id }) => id);

    const READS: readonly { readonly name: string; readonly read: ReadIds }[] = [
      {
        name: "프리미엄 아침",
        read: async ({ scheduledReminder }, page) =>
          idsOf(
            await scheduledReminder.listPremiumMorningReminderUsers(
              { ...daily, times: morning },
              page,
            ),
          ),
      },
      {
        name: "무료 아침",
        read: async ({ scheduledReminder }, page) =>
          idsOf(await scheduledReminder.listFreeMorningReminderUsers(daily, page)),
      },
      {
        name: "프리미엄 저녁",
        read: async ({ scheduledReminder }, page) =>
          idsOf(
            await scheduledReminder.listPremiumEveningReminderUsers(
              { ...daily, times: evening },
              page,
            ),
          ),
      },
      {
        name: "무료 저녁",
        read: async ({ scheduledReminder }, page) =>
          idsOf(await scheduledReminder.listFreeEveningReminderUsers(daily, page)),
      },
      {
        name: "점심 넛지",
        read: async ({ scheduledReminder }, page) =>
          idsOf(await scheduledReminder.listLunchNudgeUsers(daily, page)),
      },
      {
        name: "주간 리포트",
        read: async ({ scheduledReminder }, page) =>
          idsOf(await scheduledReminder.listWeeklyReportRecipients(period, page)),
      },
      {
        name: "월간 리포트",
        read: async ({ scheduledReminder }, page) =>
          idsOf(await scheduledReminder.listMonthlyReportRecipients(period, page)),
      },
      {
        name: "위치가 있는 아침 날씨",
        read: async ({ weatherReminder }, page) =>
          idsOf(
            await weatherReminder.listWeatherMorningUsersWithLocation(
              { timezones: TIMEZONES, times: morning, lastUse: ANY_LAST_USE },
              page,
            ),
          ),
      },
      {
        name: "위치가 없는 아침 날씨",
        read: async ({ weatherReminder }, page) =>
          idsOf(
            await weatherReminder.listWeatherMorningFallbackUsers(
              { timezones: TIMEZONES, times: morning, lastUse: ANY_LAST_USE },
              page,
            ),
          ),
      },
      {
        name: "위치가 있는 저녁 날씨",
        read: async ({ weatherReminder }, page) =>
          idsOf(
            await weatherReminder.listWeatherEveningUsersWithLocation(
              { timezones: TIMEZONES, times: evening, lastUse: ANY_LAST_USE },
              page,
            ),
          ),
      },
      {
        name: "위치가 없는 저녁 날씨",
        read: async ({ weatherReminder }, page) =>
          idsOf(
            await weatherReminder.listWeatherEveningFallbackUsers(
              { timezones: TIMEZONES, times: evening, lastUse: ANY_LAST_USE },
              page,
            ),
          ),
      },
      {
        name: "윈백",
        read: async ({ reEngagement }, page) =>
          idsOf(
            await reEngagement.listWinbackUsers(
              {
                timezones: TIMEZONES,
                lastUse: {
                  since: LAST_ACTIVE_AT,
                  until: LAST_ACTIVE_AT.add({ hours: 1 }),
                },
              },
              page,
            ),
          ),
      },
      {
        name: "온보딩",
        read: async ({ reEngagement }, page) =>
          idsOf(
            await reEngagement.listOnboardingCandidates(
              {
                timezones: TIMEZONES,
                createdSince: Temporal.Instant.from("2000-01-01T00:00:00Z"),
              },
              page,
            ),
          ),
      },
      {
        name: "찔러보기 제안",
        read: async ({ reEngagement }, page) =>
          idsOf(await reEngagement.listActiveUsersInTimezones(TIMEZONES, page)),
      },
      {
        name: "연속 기록 위기",
        read: async ({ reEngagement }, page) =>
          idsOf(await reEngagement.listStreakAtRiskUsers(today, page)),
      },
      {
        name: "주간 달성 집계",
        read: async ({ weeklyAchievementStats }, page) =>
          (await weeklyAchievementStats.groupTotalTodosByUser(period, page)).map(
            ({ userId }) => userId,
          ),
      },
    ];

    it("모든 대상 조회가 한 번에 정한 수만 읽고 이어 읽으면 빠지거나 겹치는 사람이 없다", async () => {
      // Given
      for (const plan of ["FREE", "PREMIUM"] as const) {
        for (const located of [true, false, true, false, true, false]) {
          await givenRecipient({ plan, located });
        }
      }
      const reader = createReader();

      for (const { name, read } of READS) {
        // When
        const everyone = await read(reader, WHOLE_PAGE);
        const pages: string[][] = [];
        let afterUserId: UserId | null = null;
        for (let index = 0; index < everyone.length; index += 1) {
          const page = await read(reader, { afterUserId, limit: 2 });
          pages.push(page);
          const last = page.at(-1);
          if (last == null || page.length < 2) {
            break;
          }
          afterUserId = UserId.reconstitute(last);
        }

        // Then
        expect(everyone.length, name).toBeGreaterThan(2);
        expect(Math.max(...pages.map((page) => page.length)), name).toBe(2);
        expect(pages.flat(), name).toEqual(everyone);
        expect(new Set(everyone).size, name).toBe(everyone.length);
      }
    });
  });

  describeWeeklyAchievementStatsReaderContract(async () => ({
    reader: createReader().weeklyAchievementStats,
    givenUser: givenWeeklyStatsUser,
  }));

  describeSchedulerPreferenceReaderContract(async () => ({
    reader: createReader().schedulerPreference,
    givenPreference: async ({ timezone, locale }) => {
      const userId = await insertUser();
      await client.insert(userPreference).values({ userId, timezone, locale });
      return userId;
    },
    givenUserWithoutPreference: () => insertUser(),
  }));
});
