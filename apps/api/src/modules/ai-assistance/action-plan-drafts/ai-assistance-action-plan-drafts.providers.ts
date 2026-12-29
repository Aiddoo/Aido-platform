import type { Provider } from "@nestjs/common";

import { loggerFor, provideUseCase } from "#api/platform/di/provide-use-case";
import { ClockPort } from "#api/shared/application/ports/clock.port";

import { AiGeneratorPort } from "../ai-generations/application/ports/ai-generator.port.js";
import { RequireRequestAiConsentUseCase } from "../ai-generations/application/use-cases/require-request-ai-consent.use-case.js";
import { ActionPlanGeneratorPort } from "./application/ports/action-plan-generator.port.js";
import { AiActionPlanGeneratorAdapter } from "./infrastructure/adapters/ai-action-plan-generator.adapter.js";

export const AI_ASSISTANCE_ACTION_PLAN_DRAFTS_PROVIDERS = [
  provideUseCase(AiActionPlanGeneratorAdapter, {
    generator: AiGeneratorPort,
    requestConsent: RequireRequestAiConsentUseCase,
    clock: ClockPort,
    logger: loggerFor(AiActionPlanGeneratorAdapter),
  }),
  { provide: ActionPlanGeneratorPort, useExisting: AiActionPlanGeneratorAdapter },
] satisfies Provider[];
