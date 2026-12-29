import type { Provider } from "@nestjs/common";

import { AiDataSharingConsentReaderPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import { provideUseCase } from "#api/platform/di/provide-use-case";
import { ClockPort } from "#api/shared/application/ports/clock.port";

import { AiGeneratorPort } from "./application/ports/ai-generator.port.js";
import { AiClientAppVersionReaderPort } from "./application/ports/client-app-version.reader.port.js";
import { RequestLocaleResolverPort } from "./application/ports/request-locale-resolver.port.js";
import { UserLocalePreferenceReaderPort } from "./application/ports/user-locale-preference.reader.port.js";
import { CheckScheduledAiConsentUseCase } from "./application/use-cases/check-scheduled-ai-consent.use-case.js";
import { RequireRequestAiConsentUseCase } from "./application/use-cases/require-request-ai-consent.use-case.js";
import { ResolveRequestLocaleUseCase } from "./application/use-cases/resolve-request-locale.use-case.js";
import {
  type AiProviderAdapter,
  AiProviderCatalog,
} from "./infrastructure/adapters/ai-provider.adapter.js";
import { AiSdkGeneratorAdapter } from "./infrastructure/adapters/ai-sdk-generator.adapter.js";
import { AiSpendBudgetAdapter } from "./infrastructure/adapters/ai-spend-budget.adapter.js";
import { AnthropicProviderAdapter } from "./infrastructure/adapters/anthropic-provider.adapter.js";
import { GoogleProviderAdapter } from "./infrastructure/adapters/google-provider.adapter.js";
import { LatestClientAppVersionAdapter } from "./infrastructure/adapters/latest-client-app-version.adapter.js";
import { OpenAiProviderAdapter } from "./infrastructure/adapters/openai-provider.adapter.js";
import { UserLocalePreferenceReaderAdapter } from "./infrastructure/adapters/user-locale-preference-reader.adapter.js";

export const AI_ASSISTANCE_AI_GENERATIONS_PROVIDERS = [
  AnthropicProviderAdapter,
  GoogleProviderAdapter,
  OpenAiProviderAdapter,
  {
    provide: AiProviderCatalog,
    inject: [AnthropicProviderAdapter, GoogleProviderAdapter, OpenAiProviderAdapter],
    useFactory: (...adapters: AiProviderAdapter[]) => new AiProviderCatalog(adapters),
  },
  AiSpendBudgetAdapter,
  { provide: AiGeneratorPort, useClass: AiSdkGeneratorAdapter },
  { provide: UserLocalePreferenceReaderPort, useClass: UserLocalePreferenceReaderAdapter },
  { provide: AiClientAppVersionReaderPort, useClass: LatestClientAppVersionAdapter },
  provideUseCase(CheckScheduledAiConsentUseCase, {
    consentReader: AiDataSharingConsentReaderPort,
    clientAppVersion: AiClientAppVersionReaderPort,
    clock: ClockPort,
  }),
  provideUseCase(RequireRequestAiConsentUseCase, {
    consentReader: AiDataSharingConsentReaderPort,
    clock: ClockPort,
  }),
  provideUseCase(ResolveRequestLocaleUseCase, {
    localePreferenceReader: UserLocalePreferenceReaderPort,
  }),
  { provide: RequestLocaleResolverPort, useExisting: ResolveRequestLocaleUseCase },
] satisfies Provider[];
