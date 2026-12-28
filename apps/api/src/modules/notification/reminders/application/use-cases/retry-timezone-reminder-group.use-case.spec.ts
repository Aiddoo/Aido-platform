import { withJobSignal } from "#api/shared/application/job-cancellation";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import { InMemoryExclusiveRunner } from "#test/doubles/platform/in-memory-exclusive-runner";
import { SilentLogger } from "#test/doubles/platform/silent-logger";

import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import { ReminderLockKeys } from "../reminders.lock-keys.js";
import { RetryTimezoneReminderGroupUseCase } from "./retry-timezone-reminder-group.use-case.js";

const group = {
  minute: Temporal.Instant.from("2027-11-07T06:30:00Z"),
  timezones: ["America/New_York"],
};

function createRetry(lockDelay: Temporal.DurationLike = { seconds: 0 }) {
  const clock = new FixedClock(group.minute);
  const exclusiveRunner = new InMemoryExclusiveRunner();
  const contexts: TimezoneContext[] = [];
  const failures: Error[] = [];
  const retry = new RetryTimezoneReminderGroupUseCase({
    clock,
    exclusiveRunner: {
      run: (key, work) => {
        clock.advanceBy(lockDelay);
        return exclusiveRunner.run(key, work);
      },
    },
    logger: new SilentLogger(),
    dueReminders: {
      execute: async (context) => {
        contexts.push(context);
        const failure = failures.shift();
        if (failure != null) {
          throw failure;
        }
      },
    },
  });
  return { retry, contexts, failures, clock, exclusiveRunner };
}

describe("RetryTimezoneReminderGroupUseCase", () => {
  it("가을 DST로 두 번째 온 분은 15분 뒤 재시도해도 맞춤 알림을 다시 울리지 않는다", async () => {
    // Given
    const { retry, contexts, clock } = createRetry();
    clock.advanceBy({ minutes: 15 });

    // When
    await retry.execute(group);

    // Then
    expect(contexts).toEqual([
      expect.objectContaining({ localHour: 1, localMinute: 30, reminderTimes: [] }),
    ]);
  });

  it("잠금을 얻는 동안 원래 분에서 15분이 지나면 보내지 않는다", async () => {
    // Given
    const { retry, contexts, clock } = createRetry({ seconds: 2 });
    clock.advanceBy({ minutes: 14, seconds: 59 });

    // When
    await retry.execute(group);

    // Then
    expect(contexts).toEqual([]);
  });

  it("다른 sweep과 겹치면 동시에 보내지 않고 큐가 다시 시도하도록 실패한다", async () => {
    // Given
    const { retry, contexts, exclusiveRunner } = createRetry();
    exclusiveRunner.heldKeys.add(ReminderLockKeys.timezoneSweep());

    // When
    const result = retry.execute(group);

    // Then
    await expect(result).rejects.toThrow();
    expect(contexts).toEqual([]);
  });

  it("기한이 지나면 다른 작업이 잠금을 잡고 있어도 추가 재시도를 요청하지 않는다", async () => {
    // Given
    const { retry, contexts, clock, exclusiveRunner } = createRetry();
    exclusiveRunner.heldKeys.add(ReminderLockKeys.timezoneSweep());
    clock.advanceBy({ minutes: 15, seconds: 1 });

    // When
    await retry.execute(group);

    // Then
    expect(contexts).toEqual([]);
  });

  it("다시 발송에 실패하면 잠금을 풀고 큐에 오류를 전달한다", async () => {
    // Given
    const { retry, failures, exclusiveRunner } = createRetry();
    const failure = new Error("알림 조회 실패");
    failures.push(failure);

    // When
    const result = retry.execute(group);

    // Then
    await expect(result).rejects.toBe(failure);
    expect(exclusiveRunner.heldKeys.size).toBe(0);
  });

  it("취소된 재시도 작업은 보내거나 성공으로 끝내지 않는다", async () => {
    // Given
    const { retry, contexts } = createRetry();
    const reason = new Error("cancelled");

    // When
    const result = withJobSignal(AbortSignal.abort(reason), () => retry.execute(group));

    // Then
    await expect(result).rejects.toBe(reason);
    expect(contexts).toEqual([]);
  });
});
