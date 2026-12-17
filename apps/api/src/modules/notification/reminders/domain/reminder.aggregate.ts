import { DEFAULT_TODO_REMINDER_MINUTES } from "@aido/api/vocabulary";

import { AggregateRoot } from "#api/shared/domain/model/aggregate-root";
import { MINUTE_MS } from "#api/shared/domain/time/time-units";

import { reminderLeadMinutes } from "../../shared/domain/todo-reminder-stage.constants.js";

interface ReminderProps {
  readonly scheduledMs: number;
  readonly leadMinutes: number;
}

export class Reminder extends AggregateRoot<null, ReminderProps> {
  static create(scheduledMs: number, leadMinutes: number): Reminder {
    return new Reminder(null, { scheduledMs, leadMinutes });
  }

  static reconstitute(scheduledMs: number, stageLabel: string): Reminder | null {
    const minutes = reminderLeadMinutes(stageLabel);
    return minutes == null ? null : Reminder.create(scheduledMs, minutes);
  }

  get fireAtMs(): number {
    return this.props.scheduledMs - this.props.leadMinutes * MINUTE_MS;
  }

  get stageLabel(): string {
    return `${this.props.leadMinutes}min`;
  }

  isSelected(minutes: readonly number[] | null | undefined): boolean {
    const selected: readonly number[] = minutes ?? DEFAULT_TODO_REMINDER_MINUTES;
    return selected.includes(this.props.leadMinutes);
  }

  toPrimitives(): ReminderProps {
    return { ...this.props };
  }
}
