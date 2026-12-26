import { useQuickVoiceDraftService, useSignOutEpoch } from '@src/bootstrap/providers/di-context';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { getNowInstant } from '@src/shared/date/clock';
import { useEffect, useRef, useState } from 'react';

import type { PlanRequestKey } from '../domains/plan-request.model';
import {
  createQuickVoiceDraft,
  type QuickVoiceDraft,
  QuickVoiceDraftPolicy,
} from '../domains/quick-voice-draft.model';
import type { CapturedPlan } from '../domains/voice-capture.model';
import { useOnMicrophoneLeave } from './use-on-microphone-leave';
import type { PlanApplyRequestStore } from './use-plan-apply';
import { useRecognitionLanguage } from './use-recognition-language';

interface UseQuickVoiceDraftOptions {
  /** 앱이 꺼지기 전의 기록을 이 화면에서 이어 갈 수 있다. 다른 값을 채워 연 창은 기록을 꺼내지 않는다 */
  isRecoverable: boolean;
}

export interface QuickVoiceDraftActions {
  /** 새로 듣기 시작한다. 앞 기록은 새 말이 처음 들릴 때까지 지우지 않는다 */
  startNew: () => void;
  keepHeard: (text: string) => void;
  findPlanRequest: () => PlanRequestKey | null;
  /** 나누기 요청의 키를 남긴다. 앱을 꺼도 남게 저장했을 때만 true다. 아니면 보내지 않는다 */
  keepPlanRequest: (text: string, request: PlanRequestKey) => boolean;
  /** 같은 키로 다시 보내도 소용없다. 말은 남긴다 */
  forgetPlanRequest: (request: PlanRequestKey) => void;
  keepPlan: (request: PlanRequestKey, captured: CapturedPlan) => void;
  /** 사용자가 이번에 들은 말을 버렸다 */
  discardHeard: () => void;
  /** 들은 말이 할 일이나 녹음이 됐다 */
  settle: () => void;
  applyRequestStore: PlanApplyRequestStore;
}

/**
 * 말한 뒤 할 일이 될 때까지의 기록을 기기에 남긴다. 앞의 값은 열 때 되살린 기록이고 없으면 null이다.
 * 로그아웃하거나 지운 뒤 늦게 온 답은 기록을 되살리지 않는다
 */
export function useQuickVoiceDraft({ isRecoverable }: UseQuickVoiceDraftOptions) {
  const service = useQuickVoiceDraftService();
  const signOutEpoch = useSignOutEpoch();
  const accountId = useMyAccountId();
  const [locale] = useRecognitionLanguage();
  const [startedEpoch] = useState(() => signOutEpoch.current());
  const [recoveredDraft] = useState(() => {
    const draft = isRecoverable && accountId != null ? service.find(accountId) : null;
    return draft != null && QuickVoiceDraftPolicy.getRecovery(draft, getNowInstant()) === 'offer'
      ? draft
      : null;
  });
  // 이 화면이 이어 가는 말의 기록. 아직 새 말이 들리지 않았으면 null이다. 조각 글자마다 저장소를 읽지 않게 들고 있는다
  const currentRef = useRef(recoveredDraft);

  // 앱이 뒤로 가거나 화면이 내려가면 타이머를 기다리지 않고 마지막 글자까지 쓴다
  useOnMicrophoneLeave(service.flush);
  useEffect(() => service.flush, [service]);

  const canWrite = () => signOutEpoch.current() === startedEpoch;

  const withHeardText = (text: string): QuickVoiceDraft =>
    currentRef.current == null
      ? createQuickVoiceDraft({ text, locale, spokenAt: getNowInstant() })
      : QuickVoiceDraftPolicy.withText(currentRef.current, text);

  const isStored = (draft: QuickVoiceDraft) =>
    accountId != null && service.find(accountId)?.spokenAt === draft.spokenAt;

  /** 그 사이 지웠거나 새 창이 다른 말을 남겼으면, 늦게 온 답으로 되살리거나 덮지 않는다 */
  const update = (transition: (draft: QuickVoiceDraft) => QuickVoiceDraft) => {
    const current = currentRef.current;
    if (accountId != null && canWrite() && current != null && isStored(current)) {
      currentRef.current = transition(current);
      service.save(accountId, currentRef.current);
    }
  };

  const updateRequested = (
    { idempotencyKey }: PlanRequestKey,
    transition: (draft: QuickVoiceDraft) => QuickVoiceDraft,
  ) =>
    update((draft) =>
      QuickVoiceDraftPolicy.isPlanRequestedWith(draft, idempotencyKey) ? transition(draft) : draft,
    );

  const removeIfStored = (draft: QuickVoiceDraft | null) => {
    if (accountId != null && draft != null && isStored(draft)) {
      service.remove(accountId);
    }
  };

  const actions: QuickVoiceDraftActions = {
    startNew: () => {
      service.flush();
      currentRef.current = null;
    },
    keepHeard: (text) => {
      if (accountId != null && canWrite()) {
        currentRef.current = withHeardText(text);
        service.scheduleSave(accountId, currentRef.current);
      }
    },
    findPlanRequest: () => currentRef.current?.planRequest ?? null,
    keepPlanRequest: (text, { idempotencyKey, fingerprint }) => {
      if (accountId == null || !canWrite()) {
        return false;
      }
      currentRef.current = QuickVoiceDraftPolicy.withPlanRequest(withHeardText(text), {
        idempotencyKey,
        fingerprint,
      });
      return service.save(accountId, currentRef.current) === 'saved';
    },
    forgetPlanRequest: (request) =>
      updateRequested(request, (draft) => QuickVoiceDraftPolicy.withPlanRequest(draft, null)),
    keepPlan: (request, captured) =>
      updateRequested(request, (draft) => QuickVoiceDraftPolicy.withPlan(draft, captured)),
    discardHeard: () => {
      removeIfStored(currentRef.current);
      currentRef.current = null;
    },
    settle: () => {
      removeIfStored(currentRef.current);
      // 되살린 말은 입력 칸으로 옮겨 이어 쓴다. 다시 들으려다 그만두고 저장했어도 이미 할 일이 됐다
      if (recoveredDraft?.plan == null) {
        removeIfStored(recoveredDraft);
      }
      currentRef.current = null;
    },
    applyRequestStore: {
      find: () => currentRef.current?.applyRequest ?? null,
      save: (request) =>
        update((draft) =>
          QuickVoiceDraftPolicy.withApplyRequest(
            draft,
            request == null
              ? null
              : {
                  ...request,
                  actions: [...request.actions],
                  sentAt: getNowInstant(),
                  status: 'sent',
                },
          ),
        ),
      markRefused: () =>
        update((draft) =>
          draft.applyRequest == null
            ? draft
            : QuickVoiceDraftPolicy.withApplyRequest(draft, {
                ...draft.applyRequest,
                status: 'failed',
              }),
        ),
    },
  };

  return [recoveredDraft, actions] as const;
}
