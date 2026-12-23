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

  async function insertUser(seed: Pick<WeeklyStatsUserSeed, "plan"> = {}): Promise<string> {
    sequence += 1;
    const user = createUserRowFixture({
      id: createEntityId(),
      email: `scheduler-${sequence}@example.com`,
      userTag: `SCHED${String(sequence).padStart(3, "0")}`,
      role: seed.plan === "ADMIN" ? "ADMIN" : "USER",
      subscriptionStatus: seed.plan === "PREMIUM" ? "ACTIVE" : "FREE",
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

    it("윈백 대상은 시간대 묶음과 마지막 활동 구간에 드는 사람이고 각자 시간대를 함께 준다", async () => {
      // Given
      const inside = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        lastActiveAt: "2026-11-01T00:00:00Z",
      });
      await givenReEngagementUser({ timezone: "Asia/Seoul", lastActiveAt: "2026-11-09T00:00:00Z" });
      await givenReEngagementUser({
        timezone: "America/New_York",
        lastActiveAt: "2026-11-01T00:00:00Z",
      });

      // When
      const users = await createReader().reEngagement.listWinbackUsers(
        {
          timezones: ["Asia/Seoul"],
          inactiveSince: Temporal.Instant.from("2026-10-10T00:00:00Z"),
          inactiveUntil: Temporal.Instant.from("2026-11-07T00:00:00Z"),
        },
        WHOLE_PAGE,
      );

      // Then
      expect(users).toEqual([
        {
          id: inside,
          lastActiveAt: Temporal.Instant.from("2026-11-01T00:00:00Z"),
          timezone: "Asia/Seoul",
        },
      ]);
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

    it("끝낸 할 일 수는 사람마다 숫자로 주고 끝낸 할 일이 없는 사람은 뺀다", async () => {
      // Given
      const busy = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        todos: [
          { start: today, completed: true },
          { start: "2026-11-01", completed: true },
          { start: today },
        ],
      });
      const idle = await givenReEngagementUser({
        timezone: "Asia/Seoul",
        todos: [{ start: today }],
      });

      // When
      const counts = await createReader().reEngagement.countCompletedTodosByUsers([
        UserId.reconstitute(busy),
        UserId.reconstitute(idle),
      ]);

      // Then
      expect(counts).toEqual([{ userId: busy, count: 2 }]);
      expect(typeof counts[0]?.count).toBe("number");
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
            },
            WHOLE_PAGE,
          ),
        freeMorning: (timezones: readonly string[]) =>
          reader.scheduledReminder.listFreeMorningReminderUsers(
            {
              timezones,
              today: TODAY,
              tomorrow: TOMORROW,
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
            },
            WHOLE_PAGE,
          ),
        lunchNudge: (timezones: readonly string[]) =>
          reader.scheduledReminder.listLunchNudgeUsers(
            {
              timezones,
              today: TODAY,
              tomorrow: TOMORROW,
            },
            WHOLE_PAGE,
          ),
        weatherMorning: (timezones: readonly string[]) =>
          reader.weatherReminder.listWeatherMorningUsersWithLocation(
            {
              timezones,
              times: [{ hour: 8, minute: 0 }],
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
        },
        WHOLE_PAGE,
      );
      const evening = await reader.scheduledReminder.listPremiumEveningReminderUsers(
        {
          timezones: GROUP,
          times: [{ hour: 19, minute: 0 }],
          today: TODAY,
          tomorrow: TOMORROW,
        },
        WHOLE_PAGE,
      );
      const weather = await reader.weatherReminder.listWeatherMorningUsersWithLocation(
        {
          timezones: GROUP,
          times: [{ hour: 8, minute: 0 }],
        },
        WHOLE_PAGE,
      );

      // Then
      expect(byId(morning).map(({ id, _count }) => [id, _count.todos])).toEqual(
        byId([
          { id: seoul ?? "", _count: { todos: 2 } },
          { id: tokyo ?? "", _count: { todos: 1 } },
        ]).map(({ id, _count }) => [id, _count.todos]),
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
              { ...today, times: morning },
              page,
            ),
          ),
      },
      {
        name: "무료 아침",
        read: async ({ scheduledReminder }, page) =>
          idsOf(await scheduledReminder.listFreeMorningReminderUsers(today, page)),
      },
      {
        name: "프리미엄 저녁",
        read: async ({ scheduledReminder }, page) =>
          idsOf(
            await scheduledReminder.listPremiumEveningReminderUsers(
              { ...today, times: evening },
              page,
            ),
          ),
      },
      {
        name: "무료 저녁",
        read: async ({ scheduledReminder }, page) =>
          idsOf(await scheduledReminder.listFreeEveningReminderUsers(today, page)),
      },
      {
        name: "점심 넛지",
        read: async ({ scheduledReminder }, page) =>
          idsOf(await scheduledReminder.listLunchNudgeUsers(today, page)),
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
              { timezones: TIMEZONES, times: morning },
              page,
            ),
          ),
      },
      {
        name: "위치가 없는 아침 날씨",
        read: async ({ weatherReminder }, page) =>
          idsOf(
            await weatherReminder.listWeatherMorningFallbackUsers(
              { timezones: TIMEZONES, times: morning },
              page,
            ),
          ),
      },
      {
        name: "위치가 있는 저녁 날씨",
        read: async ({ weatherReminder }, page) =>
          idsOf(
            await weatherReminder.listWeatherEveningUsersWithLocation(
              { timezones: TIMEZONES, times: evening },
              page,
            ),
          ),
      },
      {
        name: "위치가 없는 저녁 날씨",
        read: async ({ weatherReminder }, page) =>
          idsOf(
            await weatherReminder.listWeatherEveningFallbackUsers(
              { timezones: TIMEZONES, times: evening },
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
                inactiveSince: LAST_ACTIVE_AT.subtract({ hours: 1 }),
                inactiveUntil: LAST_ACTIVE_AT.add({ hours: 1 }),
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
