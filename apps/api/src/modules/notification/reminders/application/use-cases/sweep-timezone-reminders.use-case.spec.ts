import { withJobSignal } from "#api/shared/application/job-cancellation";
import { InMemorySweepCursor } from "#test/doubles/notification/in-memory-sweep-cursor";
import { RecordingNotificationPublisher } from "#test/doubles/notification/recording-notification-publisher";
import {
  RecordingEveningReminderSender,
  RecordingReminderSender,
} from "#test/doubles/notification/recording-reminder-senders";
import { RecordingTimezoneReminderEnqueuer } from "#test/doubles/notification/recording-timezone-reminder-enqueuer";
import { StubNotificationHistoryReader } from "#test/doubles/notification/stub-notification-history.reader";
import { StubScheduledReminderReader } from "#test/doubles/notification/stub-scheduled-reminder.reader";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { ImmediateUnitOfWork } from "#test/doubles/platform/immediate-unit-of-work";
import { InMemoryExclusiveRunner } from "#test/doubles/platform/in-memory-exclusive-runner";
import { RecordingOperationalAlert } from "#test/doubles/platform/recording-operational-alert";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { createTestMessageTranslator } from "#test/doubles/platform/test-message-translator";
import { TEST_CUID } from "#test/fixtures/identity/user-id.fixture";

import {
  type RecipientLocaleOf,
  recipientLocaleOf,
} from "../../../shared/domain/recipient-locale.domain-service.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import { ReminderAlerts } from "../reminders.alerts.js";
import { ReminderLogEvent } from "../reminders.log-events.js";
import { CatchUpChangedReminderHourUseCase } from "./catch-up-changed-reminder-hour.use-case.js";
import { DeliverQueuedSocialDigestUseCase } from "./deliver-queued-social-digest.use-case.js";
import { SendMorningReminderUseCase } from "./send-morning-reminder.use-case.js";
import {
  SweepTimezoneRemindersUseCase,
  TIMEZONE_REMINDER_SWEEP_CURSOR_KEY,
} from "./sweep-timezone-reminders.use-case.js";

const translator = await createTestMessageTranslator();

// 시간대 묶음마다 받은 컨텍스트를 남긴다. failures에 넣은 오류는 그 순서대로 한 번씩 던진다
class RecordingDueReminders {
  onDispatch?: () => void;
  readonly contexts: TimezoneContext[] = [];
  readonly failures: Error[] = [];

  async execute(context: TimezoneContext): Promise<void> {
    this.contexts.push(context);
    this.onDispatch?.();
    const failure = this.failures.shift();
    if (failure != null) {
      throw failure;
    }
  }
}

class RecordingSocialDigestStrategy {
  readonly calls: Array<{ context: TimezoneContext; recipientUserIds: readonly string[] }> = [];
  failWith: Error | null = null;

  async execute(
    context: TimezoneContext,
    recipientUserIds: readonly string[],
  ): Promise<{ sent: number }> {
    if (this.failWith != null) {
      throw this.failWith;
    }
    this.calls.push({ context, recipientUserIds });
    return { sent: recipientUserIds.length };
  }
}

class StubPreferenceReader extends SchedulerPreferenceReaderPort {
  timezones: string[] = [];
  failWith: Error | null = null;

  async listActiveTimezones(): Promise<string[]> {
    if (this.failWith != null) {
      throw this.failWith;
    }
    return this.timezones;
  }

  async getUserLocales(): Promise<RecipientLocaleOf> {
    return recipientLocaleOf(new Map());
  }
}

function createHarness(nowIso: string) {
  const clock = new FixedClock(Temporal.Instant.from(nowIso));
  const strategies = {
    morningReminder: new RecordingReminderSender(),
    eveningReminder: new RecordingEveningReminderSender(),
    socialDigest: new RecordingSocialDigestStrategy(),
  };
  const dueReminders = new RecordingDueReminders();
  const enqueuer = new RecordingTimezoneReminderEnqueuer();
  const unitOfWork = new ImmediateUnitOfWork();
  const preferenceReader = new StubPreferenceReader();
  preferenceReader.timezones = ["Asia/Seoul"];
  const sweepCursor = new InMemorySweepCursor();
  const exclusiveRunner = new InMemoryExclusiveRunner();
  const logger = new SilentLogger();
  const alert = new RecordingOperationalAlert();
  const orchestrator = new SweepTimezoneRemindersUseCase({
    preferenceReader,
    dueReminders,
    enqueuer,
    unitOfWork,
    sweepCursor,
    exclusiveRunner,
    clock,
    logger,
    alert,
  });
  const catchUpReminderHour = new CatchUpChangedReminderHourUseCase({
    clock,
    morningReminder: strategies.morningReminder,
    eveningReminder: strategies.eveningReminder,
    logger,
  });
  const queuedSocialDigest = new DeliverQueuedSocialDigestUseCase({
    clock,
    socialDigest: strategies.socialDigest,
    logger,
  });
  return {
    clock,
    strategies,
    dueReminders,
    enqueuer,
    unitOfWork,
    preferenceReader,
    sweepCursor,
    exclusiveRunner,
    logger,
    alert,
    orchestrator,
    catchUpReminderHour,
    queuedSocialDigest,
  };
}

// +9·+8·0·-5·-8(1월, 서머타임 없음) 시간대 10개씩
const FIFTY_TIMEZONES_IN_FIVE_OFFSETS = [
  "Asia/Seoul",
  "Asia/Tokyo",
  "Asia/Pyongyang",
  "Asia/Jayapura",
  "Pacific/Palau",
  "Asia/Dili",
  "Asia/Chita",
  "Asia/Yakutsk",
  "Asia/Khandyga",
  "Etc/GMT-9",
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Taipei",
  "Asia/Singapore",
  "Asia/Manila",
  "Asia/Kuala_Lumpur",
  "Australia/Perth",
  "Asia/Makassar",
  "Asia/Irkutsk",
  "Asia/Macau",
  "Etc/UTC",
  "Europe/London",
  "Europe/Lisbon",
  "Africa/Abidjan",
  "Africa/Accra",
  "Atlantic/Reykjavik",
  "Africa/Dakar",
  "Europe/Dublin",
  "Africa/Bamako",
  "Etc/GMT",
  "America/New_York",
  "America/Toronto",
  "America/Detroit",
  "America/Nassau",
  "America/Panama",
  "America/Jamaica",
  "America/Cancun",
  "America/Lima",
  "America/Bogota",
  "America/Guayaquil",
  "America/Los_Angeles",
  "America/Vancouver",
  "America/Tijuana",
  "Pacific/Pitcairn",
  "Etc/GMT+8",
  "US/Pacific",
  "Canada/Pacific",
  "PST8PDT",
  "America/Santa_Isabel",
  "America/Ensenada",
];

const localTimes = (contexts: readonly TimezoneContext[]) =>
  contexts.map(
    ({ timezones, localHour, localMinute }) => `${timezones.join(",")} ${localHour}:${localMinute}`,
  );

describe("타임존 리마인더 — 매분 sweep·시각 변경 따라잡기·지연 소셜 다이제스트", () => {
  describe("SweepTimezoneRemindersUseCase", () => {
    it("처리 도중 취소되면 다음 묶음을 보내지 않고 커서를 그대로 둔 채 잠금을 푼다", async () => {
      // Given
      const harness = createHarness("2024-01-16T23:00:00Z");
      harness.preferenceReader.timezones = FIFTY_TIMEZONES_IN_FIVE_OFFSETS;
      const controller = new AbortController();
      const reason = new Error("cancelled");
      harness.dueReminders.onDispatch = () => controller.abort(reason);

      // When
      const result = withJobSignal(controller.signal, () => harness.orchestrator.execute());

      // Then
      await expect(result).rejects.toBe(reason);
      expect(harness.dueReminders.contexts).toHaveLength(1);
      expect(harness.enqueuer.retries).toEqual([]);
      expect(harness.sweepCursor.marked).toEqual([]);
      expect(harness.exclusiveRunner.heldKeys.size).toBe(0);
    });

    it("활성 시간대를 조회해 그 현지 시각으로 보내기를 부른다", async () => {
      // Given
      // KST 08:00 (화요일)
      const { orchestrator, dueReminders } = createHarness("2024-01-16T23:00:00Z");

      // When
      await orchestrator.execute();

      // Then
      expect(dueReminders.contexts).toEqual([
        {
          timezones: ["Asia/Seoul"],
          localHour: 8,
          localMinute: 0,
          reminderTimes: [{ hour: 8, minute: 0 }],
          dayOfWeek: 3,
          today: Temporal.PlainDate.from("2024-01-17"),
          tomorrow: Temporal.PlainDate.from("2024-01-18"),
          userId: undefined,
        },
      ]);
    });

    it("다중 타임존을 각자의 현지 시각으로 처리한다", async () => {
      // Given
      const { orchestrator, dueReminders, preferenceReader } =
        createHarness("2024-01-16T23:00:00Z");
      preferenceReader.timezones = ["Asia/Seoul", "America/New_York"];

      // When
      await orchestrator.execute();

      // Then
      expect(localTimes(dueReminders.contexts)).toEqual([
        "Asia/Seoul 8:0",
        "America/New_York 18:0",
      ]);
    });

    it("현지 날짜·시·분이 같은 시간대는 한 묶음으로 보내기를 한 번 부른다", async () => {
      // Given
      // 서울·도쿄는 KST 08:00, 뉴욕·토론토는 전날 18:00
      const { orchestrator, dueReminders, preferenceReader } =
        createHarness("2024-01-16T23:00:00Z");
      preferenceReader.timezones = [
        "Asia/Seoul",
        "America/New_York",
        "Asia/Tokyo",
        "America/Toronto",
      ];

      // When
      await orchestrator.execute();

      // Then
      expect(localTimes(dueReminders.contexts)).toEqual([
        "Asia/Seoul,Asia/Tokyo 8:0",
        "America/New_York,America/Toronto 18:0",
      ]);
    });

    it("시간대 50개를 오프셋 5개에 걸쳐 돌면 아침 리마인더 조회는 50번이 아니라 5번이다", async () => {
      // Given
      const harness = createHarness("2024-01-16T23:00:00Z");
      harness.preferenceReader.timezones = FIFTY_TIMEZONES_IN_FIVE_OFFSETS;
      const reader = new StubScheduledReminderReader();
      const morningReminder = new SendMorningReminderUseCase({
        translator,
        reader,
        notificationPublisher: new RecordingNotificationPublisher().batch,
        notificationHistoryReader: new StubNotificationHistoryReader(),
        clock: harness.clock,
        logger: new SilentLogger(),
      });
      const orchestrator = new SweepTimezoneRemindersUseCase({
        ...harness,
        dueReminders: {
          execute: async (context) => {
            await morningReminder.execute(context);
          },
        },
      });

      // When
      await orchestrator.execute();

      // Then
      const premiumQueries = reader.queries.filter(
        ({ method }) => method === "listPremiumMorningReminderUsers",
      );
      expect(premiumQueries).toHaveLength(5);
      expect(premiumQueries.flatMap(({ params }) => params.timezones).toSorted()).toEqual(
        FIFTY_TIMEZONES_IN_FIVE_OFFSETS.toSorted(),
      );
    });

    it("활성 시간대가 없으면 보내기를 부르지 않는다", async () => {
      // Given
      const { orchestrator, dueReminders, preferenceReader } =
        createHarness("2024-01-16T23:00:00Z");
      preferenceReader.timezones = [];

      // When
      await orchestrator.execute();

      // Then
      expect(dueReminders.contexts).toEqual([]);
    });

    it("동시에 세 묶음까지만 보내고 앞뒤에 실패한 묶음을 모두 남긴다", async () => {
      // Given
      const harness = createHarness("2024-01-16T23:00:00Z");
      harness.preferenceReader.timezones = FIFTY_TIMEZONES_IN_FIVE_OFFSETS;
      const active = new Set<TimezoneContext>();
      const concurrency: number[] = [];
      const sweep = new SweepTimezoneRemindersUseCase({
        ...harness,
        dueReminders: {
          execute: async (context) => {
            active.add(context);
            concurrency.push(active.size);
            await Promise.resolve();
            active.delete(context);
            if (
              context.timezones.includes("Asia/Seoul") ||
              context.timezones.includes("America/Los_Angeles")
            ) {
              throw new Error("발송 실패");
            }
          },
        },
      });

      // When
      await sweep.execute();

      // Then
      expect(concurrency).toHaveLength(5);
      expect(Math.max(...concurrency)).toBeLessThanOrEqual(3);
      expect(harness.enqueuer.retries.map(({ timezones }) => timezones[0])).toEqual([
        "Asia/Seoul",
        "America/Los_Angeles",
      ]);
    });

    describe("놓친 분 따라잡기", () => {
      it("처음 실행하면 지금 분만 처리하고 커서에 그 분을 남긴다", async () => {
        // Given
        const { orchestrator, dueReminders, sweepCursor } = createHarness("2024-01-16T23:00:42Z");

        // When
        await orchestrator.execute();

        // Then
        expect(localTimes(dueReminders.contexts)).toEqual(["Asia/Seoul 8:0"]);
        expect(await sweepCursor.findLastCompletedAt(TIMEZONE_REMINDER_SWEEP_CURSOR_KEY)).toEqual(
          Temporal.Instant.from("2024-01-16T23:00:00Z"),
        );
      });

      it("멈춘 사이의 분을 오래된 순서로 한 번씩, 그 분의 현지 시각으로 처리한다", async () => {
        // Given
        // 07:58에 마지막으로 돌고 08:02에 다시 돈다
        const { orchestrator, dueReminders, sweepCursor, clock } =
          createHarness("2024-01-16T22:58:00Z");
        await orchestrator.execute();
        clock.advanceBy({ minutes: 4 });

        // When
        await orchestrator.execute();

        // Then
        expect(localTimes(dueReminders.contexts)).toEqual([
          "Asia/Seoul 7:58",
          "Asia/Seoul 7:59",
          "Asia/Seoul 8:0",
          "Asia/Seoul 8:1",
          "Asia/Seoul 8:2",
        ]);
        expect(sweepCursor.marked.map(String)).toEqual([
          "2024-01-16T22:58:00Z",
          "2024-01-16T22:59:00Z",
          "2024-01-16T23:00:00Z",
          "2024-01-16T23:01:00Z",
          "2024-01-16T23:02:00Z",
        ]);
      });

      it("자정을 넘겨 따라잡아도 놓친 분은 그 분의 날짜로 보낸다", async () => {
        // Given
        // KST 23:58에 멈췄다 00:01에 다시 돈다
        const { orchestrator, dueReminders, clock } = createHarness("2024-01-16T14:58:00Z");
        await orchestrator.execute();
        clock.advanceBy({ minutes: 3 });

        // When
        await orchestrator.execute();

        // Then
        expect(
          dueReminders.contexts.map(({ localHour, localMinute, today }) => [
            `${localHour}:${localMinute}`,
            today.toString(),
          ]),
        ).toEqual([
          ["23:58", "2024-01-16"],
          ["23:59", "2024-01-16"],
          ["0:0", "2024-01-17"],
          ["0:1", "2024-01-17"],
        ]);
      });

      it("같은 분에 다시 돌면 아무것도 처리하지 않는다", async () => {
        // Given
        const { orchestrator, dueReminders } = createHarness("2024-01-16T23:00:00Z");
        await orchestrator.execute();

        // When
        await orchestrator.execute();

        // Then
        expect(dueReminders.contexts).toHaveLength(1);
      });

      it("15분보다 오래된 분은 보내지 않고 버린 분 수를 사유와 함께 남기고 경보한다", async () => {
        // Given
        // 40분 동안 멈췄다
        const { orchestrator, dueReminders, clock, logger, alert } =
          createHarness("2024-01-16T22:20:00Z");
        await orchestrator.execute();
        clock.advanceBy({ minutes: 40 });

        // When
        await orchestrator.execute();

        // Then
        const caughtUp = localTimes(dueReminders.contexts).slice(1);
        expect(caughtUp).toHaveLength(15);
        expect(caughtUp[0]).toBe("Asia/Seoul 7:46");
        expect(caughtUp.at(-1)).toBe("Asia/Seoul 8:0");
        expect(logger.messages).toContainEqual({
          event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_MINUTES_SKIPPED,
          reason: "late-over-15m",
          skippedMinutes: 25,
        });
        expect(alert.alerts).toEqual([
          {
            ...ReminderAlerts.SWEEP_CATCH_UP_CAPPED,
            details: { skippedMinutes: 25, maxCatchUpMinutes: 15 },
          },
        ]);
      });

      it("다음 분 작업이 최초 작업의 재시도보다 빨라도 원래 분을 한 번만 보낸다", async () => {
        // Given
        const { orchestrator, dueReminders, preferenceReader, clock } =
          createHarness("2024-01-16T23:00:57Z");
        const enqueuedAt = clock.now();
        preferenceReader.failWith = new Error("DB Error");
        await expect(orchestrator.execute(enqueuedAt)).rejects.toBe(preferenceReader.failWith);
        preferenceReader.failWith = null;
        clock.advanceBy({ minutes: 1 });

        // When
        await orchestrator.execute(clock.now());
        await orchestrator.execute(enqueuedAt);

        // Then
        expect(localTimes(dueReminders.contexts)).toEqual(["Asia/Seoul 8:0", "Asia/Seoul 8:1"]);
      });

      it("시간대 목록을 읽지 못하면 커서를 옮기지 않아 다음 실행이 같은 분부터 처리한다", async () => {
        // Given
        // 07:59는 끝냈고 08:00 실행은 조회 실패로 멈췄다
        const { orchestrator, dueReminders, preferenceReader, sweepCursor, clock } =
          createHarness("2024-01-16T22:59:00Z");
        await orchestrator.execute();
        clock.advanceBy({ minutes: 1 });
        preferenceReader.failWith = new Error("DB Error");
        await expect(orchestrator.execute()).rejects.toBe(preferenceReader.failWith);
        preferenceReader.failWith = null;
        clock.advanceBy({ minutes: 1 });

        // When
        await orchestrator.execute();

        // Then
        expect(sweepCursor.marked.map(String)).toEqual([
          "2024-01-16T22:59:00Z",
          "2024-01-16T23:00:00Z",
          "2024-01-16T23:01:00Z",
        ]);
        expect(localTimes(dueReminders.contexts)).toEqual([
          "Asia/Seoul 7:59",
          "Asia/Seoul 8:0",
          "Asia/Seoul 8:1",
        ]);
      });
    });

    describe("에러 처리", () => {
      it("시간대 조회가 실패하면 오류 종류를 기록하고 작업을 재시도한다", async () => {
        // Given
        const { orchestrator, preferenceReader, logger } = createHarness("2024-01-16T23:00:00Z");
        preferenceReader.failWith = new Error("DB Error");

        // When
        const result = orchestrator.execute();

        // Then
        await expect(result).rejects.toBe(preferenceReader.failWith);
        expect(logger.messages).toContainEqual({
          event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_SWEEP_FAILED,
          errorType: "Error",
        });
      });

      it("실패한 묶음만 원래 분으로 재시도에 맡기고 다른 묶음과 다음 분을 처리한다", async () => {
        // Given
        const { orchestrator, dueReminders, preferenceReader, logger, enqueuer, sweepCursor } =
          createHarness("2024-01-16T23:01:37Z");
        await sweepCursor.markCompleted(
          TIMEZONE_REMINDER_SWEEP_CURSOR_KEY,
          Temporal.Instant.from("2024-01-16T22:59:00Z"),
        );
        preferenceReader.timezones = ["Asia/Seoul", "America/New_York", "Asia/Tokyo"];
        dueReminders.failures.push(new TypeError("보내기 실패"));

        // When
        await orchestrator.execute();

        // Then
        expect(localTimes(dueReminders.contexts)).toEqual([
          "Asia/Seoul,Asia/Tokyo 8:0",
          "America/New_York 18:0",
          "Asia/Seoul,Asia/Tokyo 8:1",
          "America/New_York 18:1",
        ]);
        const scheduled = enqueuer.retries.map(({ minute, timezones }) => [
          minute.toString(),
          timezones,
        ]);
        expect(scheduled).toEqual([["2024-01-16T23:00:00Z", ["Asia/Seoul", "Asia/Tokyo"]]]);
        expect(sweepCursor.marked.map(String)).toEqual([
          "2024-01-16T22:59:00Z",
          "2024-01-16T23:00:00Z",
          "2024-01-16T23:01:00Z",
        ]);
        expect(logger.messages).toContainEqual({
          event: ReminderLogEvent.TIMEZONE_AWARE_REMINDER_TIMEZONE_FAILED,
          timezones: ["Asia/Seoul", "Asia/Tokyo"],
          errorType: "TypeError",
        });
      });

      it("재시도 등록에 실패하면 커서를 그대로 두고 다음 실행에서 놓친 분부터 처리한다", async () => {
        // Given
        const { orchestrator, dueReminders, enqueuer, clock, sweepCursor } =
          createHarness("2024-01-16T22:59:00Z");
        await orchestrator.execute();
        clock.advanceBy({ minutes: 2 });
        dueReminders.failures.push(new Error("보내기 실패"));
        enqueuer.onEnqueueRetries = () => {
          throw new Error("큐 쓰기 실패");
        };

        // When
        await expect(orchestrator.execute()).rejects.toThrow("큐 쓰기 실패");
        const beforeRetry = [...sweepCursor.marked];
        await orchestrator.execute();

        // Then
        expect(beforeRetry.map(String)).toEqual(["2024-01-16T22:59:00Z"]);
        expect(localTimes(dueReminders.contexts)).toEqual([
          "Asia/Seoul 7:59",
          "Asia/Seoul 8:0",
          "Asia/Seoul 8:0",
          "Asia/Seoul 8:1",
        ]);
        expect(enqueuer.retries).toEqual([]);
      });

      it("재시도 등록 도중 취소되면 완료를 기록하지 않고 잠금을 푼다", async () => {
        // Given
        const { orchestrator, dueReminders, enqueuer, sweepCursor, exclusiveRunner } =
          createHarness("2024-01-16T23:00:00Z");
        const controller = new AbortController();
        const reason = new Error("cancelled");
        dueReminders.failures.push(new Error("보내기 실패"));
        enqueuer.onEnqueueRetries = () => controller.abort(reason);

        // When
        const result = withJobSignal(controller.signal, () => orchestrator.execute());

        // Then
        await expect(result).rejects.toBe(reason);
        expect(sweepCursor.marked).toEqual([]);
        expect(exclusiveRunner.heldKeys.size).toBe(0);
      });
    });
  });

  describe("CatchUpChangedReminderHourUseCase", () => {
    it("변경된 아침 리마인더 시간이 현재 시:분과 일치하면 morning Strategy 호출", async () => {
      // Given
      // KST 09:30
      const { catchUpReminderHour, strategies } = createHarness("2024-01-16T00:30:00Z");

      // When
      await catchUpReminderHour.execute({
        userId: "user-1",
        timezone: "Asia/Seoul",
        morningReminderHour: 9,
        morningReminderMinute: 30,
      });

      // Then
      expect(strategies.morningReminder.contexts).toEqual([
        expect.objectContaining({
          timezones: ["Asia/Seoul"],
          localHour: 9,
          localMinute: 30,
          userId: "user-1",
        }),
      ]);
    });

    it("변경된 저녁 리마인더 시간이 현재 시:분과 일치하면 evening Strategy 호출", async () => {
      // Given
      // KST 20:00
      const { catchUpReminderHour, strategies } = createHarness("2024-01-16T11:00:00Z");

      // When
      await catchUpReminderHour.execute({
        userId: "user-1",
        timezone: "Asia/Seoul",
        eveningReminderHour: 20,
        eveningReminderMinute: 0,
      });

      // Then
      expect(strategies.eveningReminder.contexts).toHaveLength(1);
    });

    it.each([
      { name: "시", at: "2024-01-16T01:00:00Z", hour: 9, minute: undefined },
      { name: "분", at: "2024-01-16T00:15:00Z", hour: 9, minute: 30 },
    ])("변경된 [$name]이 현재와 불일치하면 Strategy 미호출", async ({ at, hour, minute }) => {
      // Given
      const { catchUpReminderHour, strategies } = createHarness(at);

      // When
      await catchUpReminderHour.execute({
        userId: "user-1",
        timezone: "Asia/Seoul",
        morningReminderHour: hour,
        morningReminderMinute: minute,
      });

      // Then
      expect(strategies.morningReminder.contexts).toEqual([]);
    });

    it("에러 발생 시 throw하지 않고 로깅", async () => {
      // Given
      const { catchUpReminderHour, strategies } = createHarness("2024-01-16T00:00:00Z");
      strategies.morningReminder.failures.push(new Error("fail"));

      // When
      const result = catchUpReminderHour.execute({
        userId: "user-1",
        timezone: "Asia/Seoul",
        morningReminderHour: 9,
        morningReminderMinute: 0,
      });

      // Then
      await expect(result).resolves.toBeUndefined();
    });
  });

  describe("DeliverQueuedSocialDigestUseCase", () => {
    it("socialDigest Strategy에 위임한다", async () => {
      // Given
      const { queuedSocialDigest, strategies } = createHarness("2024-01-16T09:00:00Z");

      // When
      await queuedSocialDigest.execute({
        timezone: "Asia/Seoul",
        recipientUserIds: [TEST_CUID.USER_1],
      });

      // Then
      expect(strategies.socialDigest.calls).toEqual([
        {
          context: expect.objectContaining({
            timezones: ["Asia/Seoul"],
            today: Temporal.PlainDate.from("2024-01-16"),
          }),
          recipientUserIds: [TEST_CUID.USER_1],
        },
      ]);
    });

    it("에러 발생 시 throw하지 않고 로깅", async () => {
      // Given
      const { queuedSocialDigest, strategies } = createHarness("2024-01-16T09:00:00Z");
      strategies.socialDigest.failWith = new Error("fail");

      // When
      const result = queuedSocialDigest.execute({
        timezone: "Asia/Seoul",
        recipientUserIds: [TEST_CUID.USER_1],
      });

      // Then
      await expect(result).resolves.toBeUndefined();
    });
  });
});
