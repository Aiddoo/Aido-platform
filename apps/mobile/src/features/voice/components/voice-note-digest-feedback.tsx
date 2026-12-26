import { useVoiceNoteDigestSession } from '@src/bootstrap/providers/di-context';
import { parseErrorFeatureQuota } from '@src/features/billing/subscription/apis/entitlement.mapper';
import { reflectFeatureQuota } from '@src/features/billing/subscription/queries/entitlement-cache';
import { isAiDataSharingConsentRequiredError } from '@src/features/identity/consent/domains/consent.error';
import { markAiDataSharingConsentRequired } from '@src/features/identity/consent/queries/consent-cache';
import { getCachedMe } from '@src/features/identity/user/queries/user-cache';
import { useTrack } from '@src/shared/analytics';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';
import { match } from 'ts-pattern';

import { getVoicePlanFailure } from '../domains/voice.error';
import type { VoiceNoteDigestEvent } from '../services/voice-note-digest.session';
import { summarizePlanForAnalytics, toAnalyticsSource } from '../utils/voice-analytics';

/** 정리 화면이 닫힌 뒤 온 답에도 남은 횟수와 동의 상태를 맞추고 기록을 남기도록 Provider 트리에 한 번 둔다 */
export function VoiceNoteDigestFeedback() {
  const session = useVoiceNoteDigestSession();
  const queryClient = useQueryClient();
  const { trackEvent, trackAttributedFeatureSuccess } = useTrack();
  const reportUnexpectedError = useReportUnexpectedError('voice');

  const handleDigestEvent = useEffectEvent((event: VoiceNoteDigestEvent) =>
    match(event)
      .with({ type: 'finished' }, ({ result: { plan, featureQuota, isCharged } }) => {
        reflectFeatureQuota(queryClient, featureQuota);
        trackEvent('voice_plan_generated', {
          source: toAnalyticsSource(plan.source),
          ...summarizePlanForAnalytics(plan),
          charged: isCharged,
        });
        const accountId = getCachedMe(queryClient)?.id;
        if (accountId != null) {
          trackAttributedFeatureSuccess({ accountId, feature: 'voice_note' });
        }
      })
      .with({ type: 'stopped' }, ({ error }) => {
        if (error == null) {
          return;
        }
        // 한도에 걸린 답도 남은 횟수를 싣고 온다
        reflectFeatureQuota(queryClient, parseErrorFeatureQuota(error));
        if (isAiDataSharingConsentRequiredError(error)) {
          markAiDataSharingConsentRequired(queryClient);
          return;
        }
        trackEvent('voice_plan_failed', {
          source: toAnalyticsSource('voice-note'),
          cause: getVoicePlanFailure(error),
        });
        reportUnexpectedError(error);
      })
      .exhaustive(),
  );

  useEffect(() => session.subscribe((event) => handleDigestEvent(event)), [session]);

  return null;
}
