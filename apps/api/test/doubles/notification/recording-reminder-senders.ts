import type { EveningReminderRecipient } from "#api/modules/notification/reminders/application/use-cases/send-evening-reminder.use-case";
import type { TimezoneContext } from "#api/modules/notification/reminders/domain/local-clock.domain-service";

// 리마인더 보내기 UseCase 자리에 끼우고 받은 컨텍스트를 남긴다. failures에 넣은 오류는 그 순서대로 한 번씩 던진다
export class RecordingReminderSender {
  readonly contexts: TimezoneContext[] = [];
  readonly failures: Error[] = [];

  async execute(context: TimezoneContext): Promise<{ sent: number }> {
    this.contexts.push(context);
    const failure = this.failures.shift();
    if (failure != null) {
      throw failure;
    }
    return { sent: 0 };
  }
}

// pages를 한 묶음씩 보낸 것으로 알린 뒤 failWith가 있으면 그 오류로 멈춘다
export class RecordingEveningReminderSender {
  readonly contexts: TimezoneContext[] = [];
  pages: EveningReminderRecipient[][] = [];
  failWith: Error | null = null;

  async execute(
    context: TimezoneContext,
    enqueueDigests?: (recipients: readonly EveningReminderRecipient[]) => Promise<void>,
  ): Promise<{ sent: number }> {
    this.contexts.push(context);
    for (const page of this.pages) {
      await enqueueDigests?.(page);
    }
    if (this.failWith != null) {
      throw this.failWith;
    }
    return { sent: this.pages.flat().length };
  }
}
