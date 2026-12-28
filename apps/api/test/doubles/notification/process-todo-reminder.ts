import type { TodoReminderQueueProcessor } from "#api/modules/notification/reminders/infrastructure/jobs/todo-reminder-queue.processor";
import {
  TODO_REMINDER_QUEUE,
  type TodoReminderRuntimeJob,
} from "#api/modules/notification/reminders/infrastructure/jobs/todo-reminder.queue";

export async function processTodoReminder(
  processor: Pick<TodoReminderQueueProcessor, "processBatch">,
  data: TodoReminderRuntimeJob,
): Promise<void> {
  const failures = await processor.processBatch([
    {
      id: "single",
      name: TODO_REMINDER_QUEUE.name,
      data,
      attempt: 1,
      signal: new AbortController().signal,
    },
  ]);
  if (failures.has("single")) {
    throw failures.get("single");
  }
}
