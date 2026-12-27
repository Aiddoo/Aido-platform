import { createConsent } from '@src/features/identity/consent/__tests__/consent.fixtures';
import { DAY_MS } from '@src/shared/constants/time-units';
import { toEpochMs, toInstant } from '@src/shared/date/instant';
import { createDateKey } from '@src/testing/date-key';

import { MarketingPushPromptPolicy } from './marketing-push-prompt.model';

const NOW = toInstant('2026-11-09T09:00:00.000Z');

const SIGNED_UP_DATE = createDateKey('2026-11-08');
const NEXT_DATE = createDateKey('2026-11-09');

function daysBeforeNow(days: number, extraMs = 0) {
  return toInstant(new Date(toEpochMs(NOW) - days * DAY_MS + extraMs).toISOString());
}

describe('MarketingPushPromptPolicy', () => {
  describe('shouldPrompt', () => {
    const notAgreed = createConsent({ marketingPushAgreedAt: null });

    it.each([
      ['닫은 적 없으면 제안한다', notAgreed, null, true],
      ['거절한 지 90일이 되기 직전까지 제안하지 않는다', notAgreed, daysBeforeNow(90, 1), false],
      ['거절한 지 90일째부터 다시 제안한다', notAgreed, daysBeforeNow(90), true],
      [
        '이미 동의했으면 제안하지 않는다',
        createConsent({ marketingPushAgreedAt: NOW }),
        null,
        false,
      ],
    ] as const)('%s', (_label, consent, dismissedAt, expected) => {
      // When
      const result = MarketingPushPromptPolicy.shouldPrompt(
        { dismissedAt },
        { consent, signedUpDate: SIGNED_UP_DATE, today: NEXT_DATE, now: NOW },
      );

      // Then
      expect(result).toBe(expected);
    });

    it.each([
      ['닫은 적 없는', null],
      ['거절한 지 90일이 지난 기록이 있는', daysBeforeNow(90)],
    ] as const)('%s 사람에게도 가입한 날에는 제안하지 않는다', (_label, dismissedAt) => {
      // When
      const result = MarketingPushPromptPolicy.shouldPrompt(
        { dismissedAt },
        { consent: notAgreed, signedUpDate: SIGNED_UP_DATE, today: SIGNED_UP_DATE, now: NOW },
      );

      // Then
      expect(result).toBe(false);
    });
  });
});
