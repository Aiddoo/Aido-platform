import {
  type SocialDigestEnqueueRequest,
  TimezoneReminderEnqueuerPort,
  type TimezoneReminderRetry,
} from "#api/modules/notification/reminders/application/ports/timezone-reminder-enqueuer.port";

export class RecordingTimezoneReminderEnqueuer extends TimezoneReminderEnqueuerPort {
  readonly socialDigests: { timezone: string; recipientUserIds: string[] }[] = [];
  readonly retries: TimezoneReminderRetry[] = [];
  onEnqueueRetries?: () => void;

  enqueueReminderHourChanged(): void {}

  async enqueueSocialDigest(request: SocialDigestEnqueueRequest): Promise<void> {
    this.socialDigests.push({
      timezone: request.timezone,
      recipientUserIds: request.recipientUserIds.map((userId) => userId.value),
    });
  }

  async enqueueRetries(groups: readonly TimezoneReminderRetry[]): Promise<void> {
    this.onEnqueueRetries?.();
    this.retries.push(...groups);
  }
}
