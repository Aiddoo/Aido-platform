import { AiActionPlanGeneratorAdapter } from "#api/modules/ai-assistance/action-plan-drafts/infrastructure/adapters/ai-action-plan-generator.adapter";
import { ResolveRequestLocaleUseCase } from "#api/modules/ai-assistance/ai-generations/application/use-cases/resolve-request-locale.use-case";
import { QuotaChargedGenerationAdapter } from "#api/modules/ai-assistance/parsed-drafts/infrastructure/adapters/quota-charged-generation.adapter";
import { QuotaChargedPlanRunnerAdapter } from "#api/modules/voice/plan-applications/infrastructure/adapters/quota-charged-plan-runner.adapter";
import { FakeAiGenerator } from "#test/doubles/ai-assistance/fake-ai.generator";
import { StubAiDataSharingConsentReader } from "#test/doubles/ai-assistance/stub-ai-data-sharing-consent.reader";
import { RecordingOperationalAlert } from "#test/doubles/platform/recording-operational-alert";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { createQuotaLedgerFixture } from "#test/fixtures/access/quota-ledger.fixture";

/** 메모리 원장·FakeAiGenerator 위의 계획 흐름 부품. 원장과 생성기는 실제 구현이다. */
export function createPlanFlowFixture(
  ledgerInput: Parameters<typeof createQuotaLedgerFixture>[0] = {},
) {
  const ledgerFixture = createQuotaLedgerFixture(ledgerInput);
  const aiGenerator = new FakeAiGenerator();
  const logger = new SilentLogger();
  const clock = ledgerFixture.clock;
  const alert = new RecordingOperationalAlert();
  const consentReader = new StubAiDataSharingConsentReader();
  consentReader.decision = "AGREED";
  const quota = {
    reserve: ledgerFixture.ledger.reserve.bind(ledgerFixture.ledger),
    commit: ledgerFixture.ledger.commit.bind(ledgerFixture.ledger),
    refund: ledgerFixture.ledger.refund.bind(ledgerFixture.ledger),
    reopen: ledgerFixture.ledger.reopen.bind(ledgerFixture.ledger),
    read: ledgerFixture.ledger.read.bind(ledgerFixture.ledger),
  };
  const generator = new AiActionPlanGeneratorAdapter({
    generator: aiGenerator,
    consentReader,
    clock,
    logger,
  });
  const chargedGeneration = new QuotaChargedGenerationAdapter({ quota, logger });
  const runner = new QuotaChargedPlanRunnerAdapter({ quota, chargedGeneration });
  const requestLocaleResolver = new ResolveRequestLocaleUseCase({
    localePreferenceReader: {
      read: async () => ({ timezone: "Asia/Seoul", locale: "ko" as const }),
    },
  });
  return {
    ...ledgerFixture,
    aiGenerator,
    logger,
    clock,
    alert,
    quota,
    generator,
    runner,
    requestLocaleResolver,
  };
}
