import { useHaptics, useIdGenerator, useLogger } from '@src/bootstrap/providers/di-context';
import type { LimitReachedTrigger } from '@src/features/billing/subscription/constants/subscription.events';
import {
  isFreeOfChargeError,
  isLimitedFeatureError,
} from '@src/features/billing/subscription/domains/entitlement.error';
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
import { isConnectivityError } from '@src/shared/errors';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { noop, pick } from 'es-toolkit';
import { type Dispatch, useEffect, useEffectEvent, useRef } from 'react';
import { match } from 'ts-pattern';

import { VOICE_LOG_EVENT } from '../constants/voice-log-events';
import {
  createPreparedPlanRequest,
  PlanRequestPolicy,
  type PreparedPlanRequest,
} from '../domains/plan-request.model';
import { createPlanReviewDraft } from '../domains/plan-review-draft.model';
import {
  type QuickVoiceDraft,
  QuickVoiceDraftPolicy,
  type QuickVoiceNextStep,
} from '../domains/quick-voice-draft.model';
import type {
  AiReadingReason,
  QuickVoiceEvent,
  QuickVoiceState,
} from '../domains/quick-voice.model';
import { type QuickPlanResult, VoicePlanPolicy } from '../domains/voice-plan.model';
import { canRetryPlanFailure, getVoicePlanFailure } from '../domains/voice.error';
import { useCreateQuickPlanMutationOptions } from '../queries/voice.mutations';
import type { CreateQuickPlanInput } from '../schemas/quick-plan-request.schema';
import type { QuickVoiceDraftStore } from './use-quick-voice-draft';
import { useVoiceCaptureTelemetry } from './use-voice-capture-telemetry';

type AskingStep = Exclude<QuickVoiceNextStep, 'add' | 'compose'>;

interface UseQuickVoiceSplitOptions {
  state: QuickVoiceState;
  send: Dispatch<QuickVoiceEvent>;
  draft: QuickVoiceDraftStore;
  /** 말한 순간의 "오늘"을 읽는 시간대 */
  timeZone: string;
}

/** 들은 말을 AI가 나눌지 정하고 나눈다. 묻지 않고 차감하는 것은 구독을 방금 확인했을 때뿐이다 */
export function useQuickVoiceSplit({ state, send, draft, timeZone }: UseQuickVoiceSplitOptions) {
  const queryClient = useQueryClient();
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
  const hasPutOffConsentRef = useRef(false);

  // 동의 상태를 모르면 막지 않는다. 동의가 없으면 서버가 AI_1311로 알려 준다
  const hasAiConsent = consent == null || ConsentPolicy.hasAgreedToAiDataSharing(consent);

  const confirmEntitlements = () => {
    listenedAtRef.current = toEpochMs(getNowInstant());
    invalidateEntitlements(queryClient);
  };

  const getNextStep = (heard: QuickVoiceDraft): QuickVoiceNextStep | null => {
    const kind = QuickVoiceDraftPolicy.getKind(heard, timeZone);
    return kind === 'empty'
      ? null
      : QuickVoiceDraftPolicy.getNextStep(heard, {
          kind,
          entitlements: entitlements.data ?? null,
          isFresh: listenedAtRef.current <= entitlements.dataUpdatedAt,
          hasAiConsent,
          now: getNowInstant(),
        });
  };

  /** 안내가 바뀐 뒤 다시 알리는 것은 계정마다 한 번이다 */
  const shouldRenewConsent = () =>
    accountId != null &&
    consent != null &&
    ConsentPolicy.isAiDataSharingConsentOutdated(consent) &&
    claimConsentRenewal(accountId);

  const askConsent = ({ isRenewal }: { isRenewal: boolean }) => {
    trackEvent('ai_consent_prompt_shown', { is_renewal: isRenewal });
    send({ type: 'ask-consent' });
  };

  const split = () => {
    const isRenewal = hasAiConsent && shouldRenewConsent();
    if (hasAiConsent && !isRenewal) {
      send({ type: 'split' });
      return;
    }
    askConsent({ isRenewal });
  };

  const noteLimit = (trigger: LimitReachedTrigger) =>
    trackEvent('limit_reached_shown', {
      feature: getPremiumGateAnalyticsFeature('AI_PARSE'),
      surface: 'feed_voice',
      trigger,
    });

  /** 휴대폰이 할 일 하나로 읽지 못한 말이다. 묻거나 바로 나누는 자리로 간다 */
  const startAsking = (heard: QuickVoiceDraft, step: AskingStep) => {
    const isUnreadDate = QuickVoiceDraftPolicy.getKind(heard, timeZone) === 'unreadable-date';
    const reason: AiReadingReason = isUnreadDate ? 'unread-date' : 'several-todos';
    const needsConsent = step === 'ask-consent' || step === 'split';
    hasPutOffConsentRef.current = false;
    if (step === 'quota-used-up') {
      noteLimit('precheck');
    }
    send({ type: 'read', step: needsConsent ? 'ask' : step, reason });
    if (needsConsent) {
      split();
    }
  };

  const continueWhenConfirmed = useEffectEvent(() => {
    const heard = draft.find();
    const isWaiting = state.status === 'asking-split' || state.status === 'quota-used-up';
    if (!isWaiting || heard == null || hasPutOffConsentRef.current) {
      return;
    }
    match(getNextStep(heard))
      .with('split', 'ask-consent', split)
      .with('quota-used-up', () => {
        if (state.status === 'asking-split') {
          noteLimit('precheck');
          send({ type: 'use-up-quota' });
        }
      })
      .otherwise(noop);
  });

  // 묻는 동안 구독이 확인되면 쪽지를 두고 이어서 나눈다. 결제가 서버에 늦게 닿아도 다시 말하지 않는다
  useEffect(() => {
    continueWhenConfirmed();
  }, [state.status, entitlements.dataUpdatedAt]);

  useSplitRequest({
    state,
    send,
    draft,
    timeZone,
    onConsentRequired: () => askConsent({ isRenewal: false }),
    onLimited: () => {
      noteLimit('server');
      send({ type: 'use-up-quota' });
    },
  });

  return {
    confirmEntitlements,
    getNextStep,
    startAsking,
    split,
    /** 동의를 저장했다. 하려던 나누기를 잇는다 */
    agreeToAi: () => send({ type: 'split' }),
    /** 바뀐 안내를 미룬 것은 이전 동의가 남아 그대로 나눈다 */
    putOffConsent: () => {
      trackEvent('ai_consent_prompt_dismissed', { is_renewal: hasAiConsent });
      hasPutOffConsentRef.current = !hasAiConsent;
      send({ type: hasAiConsent ? 'split' : 'decline-consent' });
    },
  };
}

type QuickPlanRequest = PreparedPlanRequest<CreateQuickPlanInput>;

interface UseSplitRequestOptions extends UseQuickVoiceSplitOptions {
  onConsentRequired: () => void;
  /** 서버가 한도에 걸렸다고 알렸다 */
  onLimited: () => void;
}

/** 나누는 중에 들어설 때 보내고 벗어나면 끊는다. 같은 말은 앱을 다시 켜도 같은 키라 한 번만 차감된다 */
function useSplitRequest({
  state,
  send,
  draft,
  timeZone,
  onConsentRequired,
  onLimited,
}: UseSplitRequestOptions) {
  const idGenerator = useIdGenerator();
  const haptics = useHaptics();
  const logger = useLogger();
  const reportUnexpectedError = useReportUnexpectedError('voice');
  const telemetry = useVoiceCaptureTelemetry({ entry: 'feed_voice_button', mode: 'quick' });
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
    const todoPlan = VoicePlanPolicy.withMemosAsTodos(plan, { startDate });
    draft.update((current) =>
      QuickVoiceDraftPolicy.withPlan(current, { plan: todoPlan, isCharged }),
    );
    send({ type: 'planned', review: { plan: createPlanReviewDraft(todoPlan), isCharged } });
  };

  const handleFailure = (request: QuickPlanRequest, error: unknown) => {
    const isLimited = isLimitedFeatureError(error);
    // 한도에 걸린 요청은 서버가 받지 않았다. 구독한 뒤에는 새 키로 보낸다
    if (isLimited || PlanRequestPolicy.findRequestToRetry(request, error) == null) {
      draft.update((current) => QuickVoiceDraftPolicy.withPlanRequest(current, null));
    }
    if (isAiDataSharingConsentRequiredError(error)) {
      onConsentRequired();
      return;
    }
    haptics.notify('error');
    if (isLimited) {
      onLimited();
      return;
    }
    reportUnexpectedError(error);
    send({
      type: 'split-failed',
      failure: {
        isOffline: isConnectivityError(error),
        isFreeOfCharge: isFreeOfChargeError(error),
        canRetry: canRetryPlanFailure(getVoicePlanFailure(error)),
      },
    });
  };

  const requestPlan = useEffectEvent((signal: AbortSignal) => {
    const heard = draft.find();
    const request = heard == null ? null : prepareRequest(heard);
    if (heard == null || request == null) {
      logger.warn(VOICE_LOG_EVENT.DRAFT_SAVE_FAILED, { reason: 'plan-request' });
      send({
        type: 'split-failed',
        failure: { isOffline: false, isFreeOfCharge: true, canRetry: false },
      });
      return;
    }
    telemetry.planRequested();
    createQuickPlan({ ...request, signal }).then(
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
