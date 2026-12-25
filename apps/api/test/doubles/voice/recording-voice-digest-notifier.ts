import {
  type VoiceDigestReadyNotice,
  VoiceDigestNotifierPort,
} from "#api/modules/voice/voice-digests/application/ports/voice-digest-notifier.port";

export class RecordingVoiceDigestNotifier extends VoiceDigestNotifierPort {
  readonly #notices: VoiceDigestReadyNotice[] = [];
  #failure: Error | null = null;

  get notices(): readonly VoiceDigestReadyNotice[] {
    return this.#notices;
  }

  /** 다음 알림부터 저장하지 못하는 것처럼 던진다. */
  failWith(error: Error): void {
    this.#failure = error;
  }

  async notifyReady(notice: VoiceDigestReadyNotice): Promise<void> {
    if (this.#failure != null) {
      throw this.#failure;
    }
    this.#notices.push(notice);
  }
}
