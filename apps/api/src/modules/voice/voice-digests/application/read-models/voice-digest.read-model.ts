import type { ActionPlanReadModel } from "#api/modules/voice/plan-applications/voice-plan-applications.public";

import type { VoiceDigestPrimitives } from "../../domain/voice-digest.aggregate.js";

/** 녹음 정리 결과. 전사 글자는 담지 않는다 */
export interface VoiceDigestReadModel extends VoiceDigestPrimitives {
  readonly plan: ActionPlanReadModel;
}
