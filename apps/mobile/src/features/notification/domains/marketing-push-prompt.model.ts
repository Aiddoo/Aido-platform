import { type Consent, ConsentPolicy } from '@src/features/identity/consent/domains/consent.model';
import { DAY_MS } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import { diffMs, type Instant, instantSchema } from '@src/shared/date/instant';
import { z } from 'zod';

/** 계정마다 혜택·소식 제안을 마지막으로 닫은 시각 */
export const marketingPushPromptStateSchema = z.object({
  dismissedAt: instantSchema.nullable(),
});
export type MarketingPushPromptState = z.infer<typeof marketingPushPromptStateSchema>;

/** 거절하면 이 날수 동안 다시 제안하지 않는다 */
const DECLINE_COOLDOWN_DAYS = 90;

interface ShouldPromptContext {
  consent: Consent;
  signedUpDate: DateKey;
  today: DateKey;
  now: Instant;
}

function hasCooldownElapsed(prompt: MarketingPushPromptState, now: Instant): boolean {
  if (prompt.dismissedAt == null) {
    return true;
  }
  return diffMs(now, prompt.dismissedAt) >= DECLINE_COOLDOWN_DAYS * DAY_MS;
}

export const MarketingPushPromptPolicy = {
  /** 가입 때 이미 물었으므로 가입한 날에는 제안하지 않는다. 이미 동의했거나 거절한 지 90일이 안 됐을 때도 같다 */
  shouldPrompt(
    prompt: MarketingPushPromptState,
    { consent, signedUpDate, today, now }: ShouldPromptContext,
  ): boolean {
    return (
      signedUpDate < today &&
      !ConsentPolicy.hasAgreedToMarketingPush(consent) &&
      hasCooldownElapsed(prompt, now)
    );
  },
};
