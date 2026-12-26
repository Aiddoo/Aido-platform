import { useVoiceNoteDraftRepository } from '@src/bootstrap/providers/di-context';
import { getNowInstant } from '@src/shared/date/clock';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';

import { type VoiceNote, VoiceNotePolicy } from '../domains/voice-note.model';
import { isPlanApplyRefusedError } from '../domains/voice.error';
import { useApplyActionPlanMutationOptions } from '../queries/voice.mutations';

/**
 * 녹음에서 찾은 할 일을 저장하다 앱이 꺼졌으면, 보낸 그대로 같은 키로 한 번만 다시 보낸다.
 * 이미 저장됐으면 서버가 앞 결과를 줘 두 번 생기지 않는다. 답을 또 못 받으면 다음 실행으로 미룬다
 */
export function useResendVoiceNotePlans(accountId: string | null) {
  const drafts = useVoiceNoteDraftRepository();
  const { mutateAsync: applyPlan } = useMutation(useApplyActionPlanMutationOptions());

  const resend = async (ownerId: string, note: VoiceNote) => {
    const recovery = VoiceNotePolicy.getApplyRecovery(note, getNowInstant());
    if (recovery.type !== 'resend') {
      return;
    }
    const { idempotencyKey, actions, fallbackCategoryId } = recovery.request;
    // 기다리는 사이 지웠거나 사람이 다시 보냈으면 그 녹음은 건드리지 않는다
    const findSameNote = () => {
      const latest = drafts.find(ownerId, note.draftId);
      return latest?.planApplyRequest?.idempotencyKey === idempotencyKey ? latest : null;
    };
    try {
      const { todoCount } = await applyPlan({
        source: 'voice-note',
        actions,
        fallbackCategoryId,
        skippedCount: 0,
        idempotencyKey,
      });
      const latest = findSameNote();
      if (latest != null) {
        drafts.save(ownerId, VoiceNotePolicy.withAppliedAt(latest, getNowInstant(), todoCount));
      }
    } catch (error) {
      const latest = findSameNote();
      if (latest != null && isPlanApplyRefusedError(error)) {
        drafts.save(ownerId, VoiceNotePolicy.withPlanApplyRefused(latest));
      }
    }
  };

  const resendAll = useEffectEvent(async (ownerId: string) => {
    for (const note of drafts.findAll(ownerId)) {
      await resend(ownerId, note);
    }
  });

  useEffect(() => {
    if (accountId != null) {
      resendAll(accountId);
    }
  }, [accountId]);
}
