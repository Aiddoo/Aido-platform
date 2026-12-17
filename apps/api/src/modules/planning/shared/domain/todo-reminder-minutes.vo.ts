import { TODO_REMINDER_LIMITS } from "@aido/api/vocabulary";

import { ValueObject } from "#api/shared/domain/model/value-object";

import { invalidTodoReminderMinutes } from "./planning.errors.js";

export class TodoReminderMinutes extends ValueObject<readonly number[] | null> {
  static create(minutes: readonly number[] | null): TodoReminderMinutes {
    if (minutes == null) {
      return new TodoReminderMinutes(null);
    }
    const { MIN_MINUTES, MAX_MINUTES, MAX_COUNT } = TODO_REMINDER_LIMITS;
    const valid =
      minutes.length <= MAX_COUNT &&
      new Set(minutes).size === minutes.length &&
      minutes.every(
        (minute) => Number.isInteger(minute) && MIN_MINUTES <= minute && minute <= MAX_MINUTES,
      );
    if (!valid) {
      throw invalidTodoReminderMinutes();
    }
    return new TodoReminderMinutes(minutes.toSorted((left, right) => right - left));
  }

  static reconstitute(minutes: readonly number[] | null): TodoReminderMinutes {
    return new TodoReminderMinutes(minutes == null ? null : [...minutes]);
  }

  patch(minutes: readonly number[] | null | undefined): TodoReminderMinutes {
    return typeof minutes === "undefined" ? this : TodoReminderMinutes.create(minutes);
  }

  toPrimitives(): number[] | null {
    return this.value == null ? null : [...this.value];
  }
}
