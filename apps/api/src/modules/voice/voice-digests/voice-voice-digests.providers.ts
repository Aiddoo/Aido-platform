import { voiceNoteDigestResponseSchema } from "@aido/api/contracts/voice/v1";
import type { FactoryProvider, Provider } from "@nestjs/common";
import { z } from "zod";

import { QuotaLedgerPort } from "#api/modules/access/quota-charges/access-quota-charges.public";
import { ActionPlanGeneratorPort } from "#api/modules/ai-assistance/action-plan-drafts/ai-assistance-action-plan-drafts.public";
import { ResolveRequestLocaleUseCase } from "#api/modules/ai-assistance/ai-generations/ai-assistance-ai-generations.public";
import {
  ChargedPlanRunnerPort,
  PlanningContextReaderPort,
  PlanResultReplayFactoryPort,
} from "#api/modules/voice/plan-applications/voice-plan-applications.public";
import { loggerFor, provideUseCase } from "#api/platform/di/provide-use-case";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";

import { VoiceDigestNotifierPort } from "./application/ports/voice-digest-notifier.port.js";
import { VoiceDigestResultReplayPort } from "./application/ports/voice-digest-result-replay.port.js";
import { DigestVoiceNoteUseCase } from "./application/use-cases/digest-voice-note.use-case.js";
import { VoiceDigestNotifierAdapter } from "./infrastructure/adapters/voice-digest-notifier.adapter.js";
import { VOICE_DIGEST_REPLAY } from "./infrastructure/cache/voice-digest-replay.keyspace.js";

const voiceDigestResultReplayProvider: FactoryProvider<VoiceDigestResultReplayPort> = {
  provide: VoiceDigestResultReplayPort,
  inject: [PlanResultReplayFactoryPort],
  useFactory: (replayFactory: PlanResultReplayFactoryPort) =>
    replayFactory.forNamespace({
      ...VOICE_DIGEST_REPLAY,
      schema: voiceNoteDigestResponseSchema
        .omit({ featureQuota: true, charged: true })
        .extend({ model: z.string() }),
    }),
};

export const VOICE_VOICE_DIGESTS_PROVIDERS = [
  voiceDigestResultReplayProvider,
  { provide: VoiceDigestNotifierPort, useClass: VoiceDigestNotifierAdapter },
  provideUseCase(DigestVoiceNoteUseCase, {
    runner: ChargedPlanRunnerPort,
    quota: QuotaLedgerPort,
    generator: ActionPlanGeneratorPort,
    contextReader: PlanningContextReaderPort,
    requestLocaleResolver: ResolveRequestLocaleUseCase,
    replay: VoiceDigestResultReplayPort,
    notifier: VoiceDigestNotifierPort,
    clock: ClockPort,
    alert: OperationalAlertPort,
    logger: loggerFor(DigestVoiceNoteUseCase),
  }),
] satisfies Provider[];
