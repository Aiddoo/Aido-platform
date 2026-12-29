import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { TodoSchedule } from "../../domain/todo-schedule.vo.js";
import type { TodoReadModel } from "../read-models/todo.read-model.js";
import { TodoLogEvent } from "../todos.log-events.js";
import type { ApplyOwnedTodoChangeUseCase } from "./apply-owned-todo-change.use-case.js";
import type { ResolveTodoTimezoneUseCase } from "./resolve-todo-timezone.use-case.js";

export interface UpdateTodoScheduleInput {
  readonly id: number;
  readonly userId: string;
  readonly schedule: {
    readonly startDate: Temporal.PlainDate;
    readonly endDate: Temporal.PlainDate | null;
    /** HH:mm. null이면 종일이다. */
    readonly scheduledTime: string | null;
    readonly reminderMinutes?: number[] | null;
    readonly isAllDay: boolean;
  };
  /** 요청의 시간대. 없거나 잘못되면 저장된 사용자 시간대로 해석한다. */
  readonly timezone: string | undefined;
}

interface UpdateTodoScheduleDependencies {
  readonly applyOwnedTodoChange: Pick<ApplyOwnedTodoChangeUseCase, "execute">;
  readonly timezoneResolver: Pick<ResolveTodoTimezoneUseCase, "execute">;
}

export class UpdateTodoScheduleUseCase {
  readonly #dependencies: UpdateTodoScheduleDependencies;

  constructor(dependencies: UpdateTodoScheduleDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: UpdateTodoScheduleInput): Promise<TodoReadModel> {
    const { id, userId, schedule } = input;
    const { applyOwnedTodoChange, timezoneResolver } = this.#dependencies;
    const timezone = await timezoneResolver.execute(UserId.reconstitute(userId), input.timezone);

    return applyOwnedTodoChange.execute({
      id,
      userId,
      logEvent: TodoLogEvent.SCHEDULE_UPDATED,
      change: (todo, now) =>
        todo.reschedule(
          TodoSchedule.create({
            startDate: schedule.startDate,
            endDate: schedule.endDate,
            scheduledLocalTime: schedule.scheduledTime,
            isAllDay: schedule.isAllDay,
            timezone,
          }),
          now,
          schedule.reminderMinutes,
        ),
    });
  }
}
