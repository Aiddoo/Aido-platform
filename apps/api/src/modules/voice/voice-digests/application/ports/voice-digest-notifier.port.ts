import type { SupportedLocale } from "@aido/api/vocabulary";

import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { VoiceNoteId } from "../../domain/voice-note-id.vo.js";

/** 말한 글자·제목·요약은 싣지 않는다. 잠금 화면에 보이고 DB에 남기 때문이다. */
export interface VoiceDigestReadyNotice {
  readonly userId: UserId;
  readonly locale: SupportedLocale;
  readonly noteId: VoiceNoteId;
  readonly hasTodo: boolean;
}

export abstract class VoiceDigestNotifierPort {
  abstract notifyReady(notice: VoiceDigestReadyNotice): Promise<void>;
}
