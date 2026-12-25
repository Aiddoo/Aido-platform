import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { TodoId } from "../../domain/todo-id.vo.js";

export interface TodoReminderSchedule {
  readonly todoId: TodoId;
  readonly reminderMinutes?: readonly number[] | null;
  readonly scheduledTime: Temporal.Instant;
  readonly userId: UserId;
}

export abstract class TodoReminderSchedulerPort {
  /** 시각이 바뀐 할 일들의 기존 예약을 한 번에 지우고 새로 등록한다. 할 일마다 한 번만 넘긴다. */
  abstract rescheduleReminders(reminders: readonly TodoReminderSchedule[]): Promise<void>;

  /** 새로 만든 회차의 리마인더를 한 번에 등록한다. 이미 지난 시각은 등록하지 않는다. */
  abstract scheduleReminders(reminders: readonly TodoReminderSchedule[]): Promise<void>;

  /** 예약을 한 번에 지운다. 없는 작업은 무시하고 인프라 실패만 reject된다. */
  abstract cancelReminders(todoIds: readonly TodoId[]): Promise<void>;
}
