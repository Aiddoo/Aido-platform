import { useQuickVoiceDraftService } from '@src/bootstrap/providers/di-context';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { getNowInstant } from '@src/shared/date/clock';
import { useIsMutating, useMutation } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef } from 'react';

import { QuickVoiceDraftPolicy } from '../domains/quick-voice-draft.model';
import { isPlanApplyRefusedError } from '../domains/voice.error';
import { VOICE_MUTATION_KEYS } from '../queries/voice-mutation-keys';
import { useApplyActionPlanMutationOptions } from '../queries/voice.mutations';

/**
 * 말로 나눈 할 일을 저장하다 앱이 꺼졌으면, 보낸 그대로 같은 키로 한 번만 다시 보낸다.
 * 이미 저장됐으면 서버가 앞 결과를 줘 두 번 생기지 않는다. 답을 또 못 받으면 다음으로 미룬다
 */
export function useResendQuickVoiceAdd() {
  const service = useQuickVoiceDraftService();
  const accountId = useMyAccountId();
  const { mutate: applyPlan } = useMutation(useApplyActionPlanMutationOptions());
  // 화면이 다시 뜨기 전에 보낸 저장이 답을 기다리는 중이면 그 답이 온 뒤에 확인한다
  const isAdding = useIsMutating({ mutationKey: VOICE_MUTATION_KEYS.applyActionPlan() }) > 0;
  const hasResentRef = useRef(false);

  const resend = useEffectEvent((ownerId: string) => {
    const draft = service.find(ownerId);
    if (
      draft?.applyRequest == null ||
      QuickVoiceDraftPolicy.getRecovery(draft, getNowInstant()) !== 'resend-add'
    ) {
      return;
    }
    const { applyRequest } = draft;
    // 답을 기다리는 사이 새로 말했으면 그 기록은 건드리지 않는다
    const isSameDraft = () => service.find(ownerId)?.spokenAt === draft.spokenAt;
    applyPlan(
      {
        source: 'quick-voice',
        actions: applyRequest.actions,
        fallbackCategoryId: applyRequest.fallbackCategoryId,
        skippedCount: 0,
        idempotencyKey: applyRequest.idempotencyKey,
      },
      {
        onSuccess: () => {
          if (isSameDraft()) {
            service.remove(ownerId);
          }
        },
        onError: (error) => {
          if (isPlanApplyRefusedError(error) && isSameDraft()) {
            service.save(
              ownerId,
              QuickVoiceDraftPolicy.withApplyRequest(draft, { ...applyRequest, status: 'failed' }),
            );
          }
        },
      },
    );
  });

  useEffect(() => {
    if (accountId != null && !isAdding && !hasResentRef.current) {
      hasResentRef.current = true;
      resend(accountId);
    }
  }, [accountId, isAdding]);
}
