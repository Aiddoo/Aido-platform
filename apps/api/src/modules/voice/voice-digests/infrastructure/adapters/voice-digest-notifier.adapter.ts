import { Injectable } from "@nestjs/common";

import {
  createVoiceNoteDigestReadyNotificationMessage,
  PublishNotificationUseCase,
  TRANSACTIONAL_NOTIFICATION_CAMPAIGN_KEY,
} from "#api/modules/notification/notifications/notification-notifications.public";
import { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";

import type {
  VoiceDigestNotifierPort,
  VoiceDigestReadyNotice,
} from "../../application/ports/voice-digest-notifier.port.js";

@Injectable()
export class VoiceDigestNotifierAdapter implements VoiceDigestNotifierPort {
  readonly #publishNotification: PublishNotificationUseCase;
  readonly #translator: MessageTranslatorPort;

  constructor(publishNotification: PublishNotificationUseCase, translator: MessageTranslatorPort) {
    this.#translator = translator;
    this.#publishNotification = publishNotification;
  }

  async notifyReady({ userId, locale, noteId, hasTodo }: VoiceDigestReadyNotice): Promise<void> {
    const { title, body, copyKey, variantId } = createVoiceNoteDigestReadyNotificationMessage({
      translator: this.#translator,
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
