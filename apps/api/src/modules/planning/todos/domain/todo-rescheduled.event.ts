export class TodoRescheduledEvent {
  readonly eventName = "todo.rescheduled";
  readonly todoId: number;
  readonly userId: string;
  readonly scheduledTime: Temporal.Instant | null;
  readonly reminderMinutes: readonly number[] | null;

  constructor(input: {
    todoId: number;
    userId: string;
    scheduledTime: Temporal.Instant | null;
    reminderMinutes: readonly number[] | null;
  }) {
    this.todoId = input.todoId;
    this.userId = input.userId;
    this.scheduledTime = input.scheduledTime;
    this.reminderMinutes = input.reminderMinutes;
  }
}
