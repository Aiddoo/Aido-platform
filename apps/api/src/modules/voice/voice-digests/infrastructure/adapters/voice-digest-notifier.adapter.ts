import { Injectable } from "@nestjs/common";

import {
  createVoiceNoteDigestReadyNotificationMessage,
  PublishNotificationUseCase,
  TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY,
} from "#api/modules/notification/notifications/notification-notifications.public";

import type {
  VoiceDigestNotifierPort,
  VoiceDigestReadyNotice,
} from "../../application/ports/voice-digest-notifier.port.js";

@Injectable()
export class VoiceDigestNotifierAdapter implements VoiceDigestNotifierPort {
  readonly #publishNotification: PublishNotificationUseCase;

  constructor(publishNotification: PublishNotificationUseCase) {
    this.#publishNotification = publishNotification;
  }

  async notifyReady({ userId, locale, noteId, hasTodo }: VoiceDigestReadyNotice): Promise<void> {
    const { title, body, copyKey, variantId } = createVoiceNoteDigestReadyNotificationMessage({
      hasTodo,
      locale,
    });
    await this.#publishNotification.execute({
      userId: userId.value,
      type: "VOICE_NOTE_DIGEST_READY",
      title,
      body,
      copyKey,
      metadata: { noteId: noteId.value },
      purpose: "TRANSACTIONAL",
      campaignKey: TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY.VOICE_NOTE_DIGEST_READY,
      variantId,
    });
  }
}
