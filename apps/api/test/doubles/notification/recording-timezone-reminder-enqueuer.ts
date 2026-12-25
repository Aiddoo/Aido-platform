import {
  type SocialDigestEnqueueRequest,
  TimezoneReminderEnqueuerPort,
} from "#api/modules/notification/reminders/application/ports/timezone-reminder-enqueuer.port";

// 등록한 소셜 다이제스트를 큐 payload 모양으로 남긴다
export class RecordingTimezoneReminderEnqueuer extends TimezoneReminderEnqueuerPort {
  readonly socialDigests: { timezone: string; recipientUserIds: string[] }[] = [];

  enqueueReminderHourChanged(): void {}

  enqueueSocialDigest(request: SocialDigestEnqueueRequest): void {
    this.socialDigests.push({
      timezone: request.timezone,
      recipientUserIds: request.recipientUserIds.map((userId) => userId.value),
    });
  }
}
