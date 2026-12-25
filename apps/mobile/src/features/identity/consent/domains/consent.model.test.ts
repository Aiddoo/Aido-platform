import { AI_DATA_SHARING_CONSENT } from '@aido/api/vocabulary';

import { createConsent } from '../__tests__/consent.fixtures';
import { ConsentPolicy } from './consent.model';

describe('ConsentPolicy', () => {
  describe('hasAgreedToAiDataSharing', () => {
    it.each([
      ['AGREED', true],
      ['DECLINED', false],
      ['UNDECIDED', false],
    ] as const)('결정이 %s면 %s를 반환한다', (aiDataSharingDecision, expected) => {
      // When
      const result = ConsentPolicy.hasAgreedToAiDataSharing(
        createConsent({ aiDataSharingDecision }),
      );

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('isAiDataSharingConsentOutdated', () => {
    it('이전 안내 버전에 동의했으면 낡은 동의다', () => {
      // Given
      const consent = createConsent({
        aiDataSharingDecision: 'AGREED',
        aiDataSharingConsentVersion: '2026-10-26',
      });

      // When
      const result = ConsentPolicy.isAiDataSharingConsentOutdated(consent);

      // Then
      expect(result).toBe(true);
    });

    it.each([
      ['현재 안내 버전에 동의했으면', 'AGREED', AI_DATA_SHARING_CONSENT.VERSION],
      ['동의한 버전을 모르면', 'AGREED', null],
      ['거부했으면', 'DECLINED', '2026-10-26'],
      ['아직 답하지 않았으면', 'UNDECIDED', null],
    ] as const)(
      '%s 낡은 동의가 아니다',
      (_label, aiDataSharingDecision, aiDataSharingConsentVersion) => {
        // When
        const result = ConsentPolicy.isAiDataSharingConsentOutdated(
          createConsent({ aiDataSharingDecision, aiDataSharingConsentVersion }),
        );

        // Then
        expect(result).toBe(false);
      },
    );
  });
});
