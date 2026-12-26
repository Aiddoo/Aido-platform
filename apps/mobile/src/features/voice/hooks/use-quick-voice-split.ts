import { useHaptics, useIdGenerator, useLogger } from '@src/bootstrap/providers/di-context';
import type { LimitReachedTrigger } from '@src/features/billing/subscription/constants/subscription.events';
import { isLimitedFeatureError } from '@src/features/billing/subscription/domains/entitlement.error';
import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { invalidateEntitlements } from '@src/features/billing/subscription/queries/entitlement-cache';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { getPremiumGateAnalyticsFeature } from '@src/features/billing/subscription/utils/subscription-analytics';
import { useClaimAiConsentRenewal } from '@src/features/device/coachmark/hooks/use-claim-ai-consent-renewal';
import { isAiDataSharingConsentRequiredError } from '@src/features/identity/consent/domains/consent.error';
import { ConsentPolicy } from '@src/features/identity/consent/domains/consent.model';
import { useGetConsentQueryOptions } from '@src/features/identity/consent/queries/consent.queries';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useTrack } from '@src/shared/analytics';
import { getNowInstant } from '@src/shared/date/clock';
import { toEpochMs } from '@src/shared/date/instant';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pick } from 'es-toolkit';
import { type Dispatch, useEffect, useEffectEvent, useRef, useState } from 'react';
import { match } from 'ts-pattern';

import { VOICE_LOG_EVENT } from '../constants/voice-log-events';
import { PHONE_READABLE_PLAN_TIMEOUT_MS } from '../constants/voice.constants';
import { type AiMiss, toAiMiss } from '../domains/ai-miss.model';
import {
  createPreparedPlanRequest,
  PlanRequestPolicy,
  type PreparedPlanRequest,
} from '../domains/plan-request.model';
import { createPlanReviewDraft } from '../domains/plan-review-draft.model';
import type { PlannedTodo } from '../domains/planned-action.model';
import { type QuickVoiceDraft, QuickVoiceDraftPolicy } from '../domains/quick-voice-draft.model';
import type { QuickVoiceEvent, QuickVoiceState } from '../domains/quick-voice.model';
import { type QuickPlanResult, VoicePlanPolicy } from '../domains/voice-plan.model';
import { useCreateQuickPlanMutationOptions } from '../queries/voice.mutations';
import type { CreateQuickPlanInput } from '../schemas/quick-plan-request.schema';
import { useMatchCategory } from './use-match-category';
import type { QuickVoiceDraftStore } from './use-quick-voice-draft';
import { useVoiceCaptureTelemetry } from './use-voice-capture-telemetry';

interface UseQuickVoiceSplitOptions {
  state: QuickVoiceState;
  send: Dispatch<QuickVoiceEvent>;
  draft: QuickVoiceDraftStore;
  /** 말한 순간의 "오늘"을 읽는 시간대 */
  timeZone: string;
  /** AI 없이 휴대폰이 읽었다 */
  onReadOnPhone: (todo: PlannedTodo) => void;
}

/** 들은 말을 AI가 할 일로 정리한다. AI를 쓸 수 없으면 휴대폰이 읽거나 사람이 고른다 */
export function useQuickVoiceSplit({
  state,
  send,
  draft,
  timeZone,
  onReadOnPhone,
}: UseQuickVoiceSplitOptions) {
  const queryClient = useQueryClient();
  const haptics = useHaptics();
  const { trackEvent } = useTrack();
  const accountId = useMyAccountId();
  const claimConsentRenewal = useClaimAiConsentRenewal();
  const { data: consent } = useQuery({
    ...useGetConsentQueryOptions(),
    // 말하지 않는 사람도 할 일 화면을 열 때마다 받지 않게 한다
    enabled: state.status !== 'resting',
  });
  const entitlements = useQuery(useGetEntitlementsQueryOptions());
  // 이 말을 듣기 시작한 뒤에 받은 구독 정보만 믿는다
  const listenedAtRef = useRef(Number.POSITIVE_INFINITY);
  // 미룬 동의를 말할 때마다 다시 묻지 않는다
  const [hasPutOffConsent, setHasPutOffConsent] = useState(false);

  const getAiConsent = () => {
    if (consent != null && ConsentPolicy.hasAgreedToAiDataSharing(consent)) {
      return 'agreed';
    }
    if (hasPutOffConsent) {
      return 'put-off';
    }
    // 동의 상태를 모르면 막지 않는다. 동의가 없으면 서버가 AI_1311로 알려 준다
    return consent == null ? 'agreed' : 'missing';
  };
  const aiConsent = getAiConsent();

  /** 안내가 바뀐 뒤 다시 알리는 것은 계정마다 한 번이다 */
  const shouldRenewConsent = () =>
    accountId != null &&
    consent != null &&
    ConsentPolicy.isAiDataSharingConsentOutdated(consent) &&
    claimConsentRenewal(accountId);

  const askConsent = ({ isRenewal }: { isRenewal: boolean }) => {
    trackEvent('ai_consent_prompt_shown', { is_renewal: isRenewal });
    send({ type: 'ask-consent', isRenewal });
  };

  const split = () => {
    const isRenewal = aiConsent === 'agreed' && shouldRenewConsent();
    if (aiConsent !== 'agreed' || isRenewal) {
      askConsent({ isRenewal });
      return;
    }
    send({ type: 'split' });
  };

  const goOnWithoutAi = (miss: AiMiss, limitTrigger: LimitReachedTrigger) => {
    const heard = draft.find();
    if (heard == null) {
      send({ type: 'rest' });
      return;
    }
    const step = QuickVoiceDraftPolicy.getStepWithoutAi(heard, { miss, timeZone });
    if (step.type === 'add') {
      onReadOnPhone(step.todo);
      return;
    }
    if (miss.cause === 'quota-used-up') {
      trackEvent('limit_reached_shown', {
        feature: getPremiumGateAnalyticsFeature('AI_PARSE'),
        surface: 'feed_voice',
        trigger: limitTrigger,
      });
    }
    if (miss.cause === 'offline' || miss.cause === 'failed') {
      haptics.notify('error');
    }
    send({ type: 'miss-ai', kind: step.kind, miss });
  };

  const isUsedUpNoteOpen = state.status === 'ai-missed' && state.miss.cause === 'quota-used-up';
  const hasFullAccess =
    entitlements.data != null && EntitlementPolicy.hasFullAccess(entitlements.data);
  const continueSubscribed = useEffectEvent(() => {
    if (isUsedUpNoteOpen) {
      split();
    }
  });

  // 다 썼다는 쪽지를 둔 채 구독이 확인되면 이어서 정리한다. 결제가 서버에 늦게 닿아도 다시 말하지 않는다
  useEffect(() => {
    if (hasFullAccess) {
      continueSubscribed();
    }
  }, [hasFullAccess]);

  useSplitRequest({
    state,
    send,
    draft,
    timeZone,
    onConsentRequired: () => askConsent({ isRenewal: false }),
    onMissed: (miss) => goOnWithoutAi(miss, 'server'),
  });

  return {
    hasPutOffConsent,
    confirmEntitlements: () => {
      listenedAtRef.current = toEpochMs(getNowInstant());
      invalidateEntitlements(queryClient);
    },
    /** 다 들었다. 이 말을 어떻게 읽을지 정한다 */
    readHeard: () => {
      const heard = draft.find();
      if (heard == null) {
        send({ type: 'rest' });
        return;
      }
      const step = QuickVoiceDraftPolicy.getNextStep(heard, {
        entitlements: entitlements.data ?? null,
        isFresh: listenedAtRef.current <= entitlements.dataUpdatedAt,
        aiConsent,
        now: getNowInstant(),
      });
      match(step)
        .with('suggest-voice-note', () => send({ type: 'exceed-length' }))
        .with('ask-consent', () => askConsent({ isRenewal: false }))
        .with('quota-used-up', 'consent-put-off', (cause) => goOnWithoutAi({ cause }, 'precheck'))
        .with('split', split)
        .exhaustive();
    },
    split,
    /** 동의를 저장했다. 하려던 정리를 잇는다 */
    agreeToAi: () => send({ type: 'split' }),
    putOffConsent: () => {
      const isRenewal = state.status === 'asking-consent' && state.isRenewal;
      trackEvent('ai_consent_prompt_dismissed', { is_renewal: isRenewal });
      // 바뀐 안내를 미뤄도 이전 동의가 남아 그대로 정리한다
      if (isRenewal) {
        send({ type: 'split' });
        return;
      }
      setHasPutOffConsent(true);
      goOnWithoutAi({ cause: 'consent-put-off' }, 'precheck');
    },
  };
}

type QuickPlanRequest = PreparedPlanRequest<CreateQuickPlanInput>;

interface UseSplitRequestOptions extends Omit<UseQuickVoiceSplitOptions, 'onReadOnPhone'> {
  onConsentRequired: () => void;
  onMissed: (miss: AiMiss) => void;
}

/** 정리하는 중에 들어설 때 보내고 벗어나면 끊는다. 같은 말은 앱을 다시 켜도 같은 키라 한 번만 차감된다 */
function useSplitRequest({
  state,
  send,
  draft,
  timeZone,
  onConsentRequired,
  onMissed,
}: UseSplitRequestOptions) {
  const idGenerator = useIdGenerator();
  const logger = useLogger();
  const reportUnexpectedError = useReportUnexpectedError('voice');
  const telemetry = useVoiceCaptureTelemetry({ entry: 'feed_voice_button', mode: 'quick' });
  const matchCategory = useMatchCategory();
  const { mutateAsync: createQuickPlan } = useMutation(useCreateQuickPlanMutationOptions());

  /** 키를 기기에 남기지 못했으면 null이다. 앱이 꺼진 뒤 같은 요청으로 알아볼 수 없어 두 번 차감될 수 있다 */
  const prepareRequest = (heard: QuickVoiceDraft): QuickPlanRequest | null => {
    const request = createPreparedPlanRequest<CreateQuickPlanInput>({
      previous: heard.planRequest,
      input: { text: heard.text, source: 'quick-voice', spokenAt: heard.spokenAt },
      createIdempotencyKey: idGenerator.create,
    });
    const isKept = draft.update((current) =>
      QuickVoiceDraftPolicy.withPlanRequest(
        current,
        pick(request, ['idempotencyKey', 'fingerprint']),
      ),
    );
    return isKept ? request : null;
  };

  const handlePlan = (heard: QuickVoiceDraft, { plan, isCharged }: QuickPlanResult) => {
    const { startDate } = QuickVoiceDraftPolicy.getReadingMoment(heard, timeZone);
    const { actions, ...todoPlan } = VoicePlanPolicy.withMemosAsTodos(plan, { startDate });
    const matchedPlan = { ...todoPlan, actions: actions.map(matchCategory) };
    draft.update((current) =>
      QuickVoiceDraftPolicy.withPlan(current, { plan: matchedPlan, isCharged }),
    );
    if (actions.length === 0) {
      onMissed({ cause: 'nothing-found', isFreeOfCharge: !isCharged });
      return;
    }
    send({ type: 'planned', review: { plan: createPlanReviewDraft(matchedPlan), isCharged } });
  };

  const handleFailure = (request: QuickPlanRequest, error: unknown) => {
    // 한도에 걸린 요청은 서버가 받지 않았다. 구독한 뒤에는 새 키로 보낸다
    if (
      isLimitedFeatureError(error) ||
      PlanRequestPolicy.findRequestToRetry(request, error) == null
    ) {
      draft.update((current) => QuickVoiceDraftPolicy.withPlanRequest(current, null));
    }
    if (isAiDataSharingConsentRequiredError(error)) {
      onConsentRequired();
      return;
    }
    const miss = toAiMiss(error);
    if (miss.cause !== 'quota-used-up') {
      reportUnexpectedError(error);
    }
    onMissed(miss);
  };

  const requestPlan = useEffectEvent((signal: AbortSignal) => {
    const heard = draft.find();
    const request = heard == null ? null : prepareRequest(heard);
    if (heard == null || request == null) {
      logger.warn(VOICE_LOG_EVENT.DRAFT_SAVE_FAILED, { reason: 'plan-request' });
      onMissed({ cause: 'failed', isFreeOfCharge: true, canRetry: false });
      return;
    }
    telemetry.planRequested();
    const timeoutMs = QuickVoiceDraftPolicy.canReadOnPhone(heard, timeZone)
      ? PHONE_READABLE_PLAN_TIMEOUT_MS
      : undefined;
    createQuickPlan({ ...request, signal, timeoutMs }).then(
      (result) => {
        if (!signal.aborted) {
          handlePlan(heard, result);
        }
      },
      (error: unknown) => {
        if (!signal.aborted) {
          handleFailure(request, error);
        }
      },
    );
  });

  useEffect(() => {
    if (state.status !== 'splitting') {
      return;
    }
    const request = new AbortController();
    requestPlan(request.signal);

    return () => request.abort();
  }, [state.status]);
}
