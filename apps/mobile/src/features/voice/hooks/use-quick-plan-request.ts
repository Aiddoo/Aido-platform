import { useIdGenerator, useLogger } from '@src/bootstrap/providers/di-context';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { isAiDataSharingConsentRequiredError } from '@src/features/identity/consent/domains/consent.error';
import { useAiDataSharingConsentGate } from '@src/features/identity/consent/hooks/use-ai-data-sharing-consent-gate';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { VOICE_LOG_EVENT } from '../constants/voice-log-events';
import { PlanRequestPolicy } from '../domains/plan-request.model';
import type { CapturedPlan } from '../domains/voice-capture.model';
import { useCreateQuickPlanMutationOptions } from '../queries/voice.mutations';
import type { CreateQuickPlanInput } from '../schemas/quick-plan-request.schema';
import type { QuickVoiceDraftActions } from './use-quick-voice-draft';

interface UseQuickPlanRequestOptions {
  /** 보내기 전에 키를, 받은 뒤에 결과를 남길 기록 */
  draft: Pick<
    QuickVoiceDraftActions,
    'findPlanRequest' | 'forgetPlanRequest' | 'keepPlan' | 'keepPlanRequest'
  >;
  /** 한도 안내에서 구독 화면으로 갈 때. 시트는 닫고 떠난다 */
  onSubscribe: () => void;
}

interface QuickPlanRequestActions {
  send: (text: string) => Promise<CapturedPlan>;
  isConsentRequired: boolean;
  rememberConsentAsked: (wasAsked: boolean) => void;
  abort: () => void;
}

/** 들은 글자로 계획을 요청한다. 같은 글자의 재시도는 앱을 다시 켜도 같은 키로 보내고, 동의가 막으면 한 번 묻고 이어서 보낸다 */
export function useQuickPlanRequest({
  draft,
  onSubscribe,
}: UseQuickPlanRequestOptions): QuickPlanRequestActions {
  const idGenerator = useIdGenerator();
  const logger = useLogger();
  const aiConsent = useAiDataSharingConsentGate();
  const gate = useEntitlementGate('AI_PARSE', { surface: 'add_todo_sheet' });
  const createQuickPlan = useMutation(useCreateQuickPlanMutationOptions());
  const hasAskedConsentRef = useRef(false);
  const [isConsentRequired, setIsConsentRequired] = useState(false);
  const planAbortRef = useRef<AbortController | null>(null);

  useEffect(() => () => planAbortRef.current?.abort(), []);

  const send = async (text: string): Promise<CapturedPlan> => {
    const request = PlanRequestPolicy.preparePlanRequest<CreateQuickPlanInput>({
      previous: draft.findPlanRequest(),
      input: { text, source: 'quick-voice' },
      createIdempotencyKey: idGenerator.create,
    });
    setIsConsentRequired(false);
    // 키가 남지 않은 요청은 앱이 꺼진 뒤 같은 요청으로 알아볼 수 없어 두 번 차감될 수 있다
    if (!draft.keepPlanRequest(text, request)) {
      logger.warn(VOICE_LOG_EVENT.DRAFT_SAVE_FAILED, { reason: 'plan-request' });
      throw new Error('[useQuickPlanRequest] 요청 키를 기기에 남기지 못해 보내지 않는다');
    }
    const abortController = new AbortController();
    planAbortRef.current = abortController;

    try {
      const { plan, isCharged } = await createQuickPlan.mutateAsync({
        ...request,
        signal: abortController.signal,
      });
      draft.keepPlan(request, { plan, isCharged });
      return { plan, isCharged };
    } catch (error) {
      if (PlanRequestPolicy.findRequestToRetry(request, error) == null) {
        draft.forgetPlanRequest(request);
      }
      // 서버가 한도로 막았으면 안내 시트를 띄운다. 끊은 요청은 알리지 않는다
      if (!abortController.signal.aborted) {
        gate.promptIfBlockedError(error, { onSubscribe });
      }
      if (isAiDataSharingConsentRequiredError(error) && !hasAskedConsentRef.current) {
        hasAskedConsentRef.current = true;
        if (await aiConsent.requestAgreement()) {
          return send(text);
        }
      }
      // 이번 시도는 끝났다. 앞에서 나중에를 눌렀어도 다시 정리하면 안내를 다시 본다
      hasAskedConsentRef.current = false;
      setIsConsentRequired(isAiDataSharingConsentRequiredError(error));
      throw error;
    }
  };

  return {
    send,
    isConsentRequired,
    rememberConsentAsked: (wasAsked: boolean) => {
      hasAskedConsentRef.current = wasAsked;
    },
    abort: () => planAbortRef.current?.abort(),
  };
}
