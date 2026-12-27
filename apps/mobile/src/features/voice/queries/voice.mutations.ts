import { useHaptics, useVoiceApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { emitTodoCreated } from '@src/core/events/todo-created';
import { parseErrorFeatureQuota } from '@src/features/billing/subscription/apis/entitlement.mapper';
import {
  markEntitlementsStale,
  reflectFeatureQuota,
} from '@src/features/billing/subscription/queries/entitlement-cache';
import { isAiDataSharingConsentRequiredError } from '@src/features/identity/consent/domains/consent.error';
import { markAiDataSharingConsentRequired } from '@src/features/identity/consent/queries/consent-cache';
import { getCachedMe } from '@src/features/identity/user/queries/user-cache';
import { settleTodoBatchWrite } from '@src/features/planning/todo/queries/todo-cache';
import { useTrack } from '@src/shared/analytics';
import { NetworkError } from '@src/shared/errors';
import { t } from '@src/shared/i18n';
import { useMutationErrorFeedback } from '@src/shared/query/use-mutation-error-feedback';
import { useAppToast } from '@src/shared/ui';
import { mutationOptions, useQueryClient, onlineManager } from '@tanstack/react-query';
import { match } from 'ts-pattern';

import { PLAN_IN_PROGRESS_RETRY } from '../constants/voice.constants';
import type { PreparedPlanRequest } from '../domains/plan-request.model';
import type { PlannedAction } from '../domains/planned-action.model';
import type { AppliedPlanResult, VoicePlanSource } from '../domains/voice-plan.model';
import { getVoicePlanFailure, isPlanInProgressError } from '../domains/voice.error';
import type { CreateQuickPlanInput } from '../schemas/quick-plan-request.schema';
import type { VoiceNoteDigestInput } from '../schemas/voice-note-digest-request.schema';
import { toAnalyticsSource, summarizePlanForAnalytics } from '../utils/voice-analytics';
import { VOICE_MUTATION_KEYS } from './voice-mutation-keys';

/** 응답을 놓친 뒤 다시 보냈는데 앞선 요청이 아직 처리 중이면 안내만 하고 끝내지 않고 결과가 나올 때까지 기다린다 */
const planInProgressRetryOptions = {
  retry: (failureCount: number, error: unknown) =>
    isPlanInProgressError(error) && failureCount < PLAN_IN_PROGRESS_RETRY.maxCount,
  retryDelay: PLAN_IN_PROGRESS_RETRY.delayMs,
} as const;

export interface ApplyActionPlanVariables {
  source: VoicePlanSource;
  actions: readonly PlannedAction[];
  fallbackCategoryId: number;
  skippedCount: number;
  idempotencyKey: string;
}

/** 계획을 저장하는 요청 하나와 저장된 뒤 늘 하는 일. 결과를 어디에 보일지는 부르는 쪽이 정한다 */
function useActionPlanApplication() {
  const haptics = useHaptics();
  const voiceApi = useVoiceApi();
  const queryClient = useQueryClient();
  const { trackEvent, trackAttributedFeatureSuccess } = useTrack();

  const reportApplied = (
    { todos, hasMemo }: AppliedPlanResult,
    { source, skippedCount }: ApplyActionPlanVariables,
  ) => {
    haptics.notify('success');
    emitTodoCreated();
    trackEvent('voice_plan_applied', {
      source: toAnalyticsSource(source),
      todo_count: todos.length,
      memo_count: hasMemo ? 1 : 0,
      skipped_count: skippedCount,
    });
    const accountId = getCachedMe(queryClient)?.id;
    if (accountId != null) {
      trackAttributedFeatureSuccess({ accountId, feature: 'todo_creation' });
      if (source === 'quick-voice') {
        trackAttributedFeatureSuccess({ accountId, feature: 'voice_quick' });
      }
    }
  };

  const requestOptions = {
    mutationKey: VOICE_MUTATION_KEYS.applyActionPlan(),
    // 오프라인에도 멈춰 기다리지 않고 바로 실패해 고친 카드를 남긴 채 안내한다
    networkMode: 'always' as const,
    mutationFn: async ({
      source,
      actions,
      fallbackCategoryId,
      idempotencyKey,
    }: ApplyActionPlanVariables) =>
      unwrap(
        await voiceApi.applyActionPlan({ source, actions, fallbackCategoryId }, idempotencyKey),
      ),
    // 응답을 놓친 실패도 서버에는 저장됐을 수 있다. 저장 완료가 다시 받기를 기다리지 않게 돌려주지 않는다
    onSettled: () => {
      settleTodoBatchWrite(queryClient);
    },
  };

  return { requestOptions, reportApplied };
}

interface ApplyActionPlanMutationOptionsInput {
  /** 저장이 끝났다. `mutate` 콜백과 달리 화면이 내려간 뒤에 응답이 와도 불린다 */
  onSaved?: (saved: { todoCount: number }) => void;
}

/** 차감 없이 저장하고 같은 키면 서버가 저장한 결과를 준다 */
export function useApplyActionPlanMutationOptions({
  onSaved,
}: ApplyActionPlanMutationOptionsInput = {}) {
  const { requestOptions, reportApplied } = useActionPlanApplication();
  const toast = useAppToast();
  const showMutationError = useMutationErrorFeedback();

  return mutationOptions({
    ...requestOptions,
    onSuccess: (applied, variables) => {
      const todoCount = applied.todos.length;
      onSaved?.({ todoCount });
      reportApplied(applied, variables);
      toast.success(
        match({ hasTodos: todoCount > 0, hasMemo: applied.hasMemo })
          .with({ hasTodos: true, hasMemo: true }, () =>
            t('voicePlan:applied.todosAndMemo', { count: todoCount }),
          )
          .with({ hasTodos: true }, () => t('voicePlan:applied.todos', { count: todoCount }))
          .otherwise(() => t('voicePlan:applied.memo')),
      );
    },
    onError: (error) => {
      const cause = getVoicePlanFailure(error);
      showMutationError(error, {
        feature: 'voice',
        title: t(`voicePlan:failure.${cause}.title`),
        description: t(`voicePlan:failure.${cause}.description`),
      });
    },
    meta: { errorFeedback: false },
  });
}

/** 고양이에게 말한 할 일을 저장한다. 결과와 실패는 말하기 상태가 말풍선과 쪽지로 보여 토스트를 띄우지 않는다 */
export function useAddSpokenTodosMutationOptions() {
  const { requestOptions, reportApplied } = useActionPlanApplication();

  return mutationOptions({
    ...requestOptions,
    onSuccess: reportApplied,
    meta: { errorFeedback: false },
  });
}

interface CreateQuickPlanVariables extends PreparedPlanRequest<CreateQuickPlanInput> {
  /** 나누기를 그만두면 끊는다. 끊어도 키가 같으면 다시 보낼 때 두 번 차감되지 않는다 */
  signal?: AbortSignal;
}

/** 실패는 말하기 상태가 들은 말을 든 쪽지로 보여 여기서 알리지 않는다 */
export function useCreateQuickPlanMutationOptions() {
  const voiceApi = useVoiceApi();
  const queryClient = useQueryClient();
  const { trackEvent } = useTrack();

  return mutationOptions({
    mutationKey: VOICE_MUTATION_KEYS.createQuickPlan(),
    ...planInProgressRetryOptions,
    // 오프라인에도 멈춰 기다리지 않고 바로 실패해 글자를 남긴 채 안내한다
    networkMode: 'always',
    mutationFn: async ({ input, idempotencyKey, signal }: CreateQuickPlanVariables) =>
      unwrap(await voiceApi.createQuickPlan(input, idempotencyKey, signal)),
    onSuccess: async ({ plan, featureQuota, isCharged }) => {
      await reflectFeatureQuota(queryClient, featureQuota);
      trackEvent('voice_plan_generated', {
        source: toAnalyticsSource(plan.source),
        ...summarizePlanForAnalytics(plan),
        charged: isCharged,
      });
    },
    onError: async (error, { input, signal }) => {
      if (signal?.aborted === true) {
        markEntitlementsStale(queryClient);
        return;
      }
      // 까닭을 가리기 전에 횟수부터 서버와 맞춘다. 한도에 걸린 답도 남은 횟수를 싣고 온다
      await reflectFeatureQuota(queryClient, parseErrorFeatureQuota(error));
      // 동의 안내는 AI를 요청한 화면이 띄우고, 동의하면 같은 요청을 다시 보낸다
      if (isAiDataSharingConsentRequiredError(error)) {
        markAiDataSharingConsentRequired(queryClient);
        return;
      }

      trackEvent('voice_plan_failed', {
        source: toAnalyticsSource(input.source),
        cause: getVoicePlanFailure(error),
      });
    },
    meta: { errorFeedback: false },
  });
}

interface CreateVoiceNoteDigestVariables extends PreparedPlanRequest<VoiceNoteDigestInput> {
  /** 화면을 떠나면 끊는다. 키가 기기에 남아 있어 다시 눌러도 두 번 차감되지 않는다 */
  signal?: AbortSignal;
}

export function useCreateVoiceNoteDigestMutationOptions() {
  const voiceApi = useVoiceApi();
  const queryClient = useQueryClient();
  const { trackEvent, trackAttributedFeatureSuccess } = useTrack();
  const haptics = useHaptics();

  return mutationOptions({
    mutationKey: VOICE_MUTATION_KEYS.createVoiceNoteDigest(),
    ...planInProgressRetryOptions,
    // 오프라인에도 멈춰 기다리지 않고 바로 실패해 글자를 남긴 채 안내한다
    networkMode: 'always',
    mutationFn: async ({ input, idempotencyKey, signal }: CreateVoiceNoteDigestVariables) => {
      // 긴 글 정리는 응답 대기 시간이 길어 오프라인이 확실하면 연결 시도를 기다리지 않고 바로 실패시킨다
      if (!onlineManager.isOnline()) {
        throw new NetworkError();
      }
      return unwrap(await voiceApi.createVoiceNoteDigest(input, idempotencyKey, signal));
    },
    onSuccess: async ({ plan, featureQuota, isCharged }) => {
      await reflectFeatureQuota(queryClient, featureQuota);
      trackEvent('voice_plan_generated', {
        source: toAnalyticsSource(plan.source),
        ...summarizePlanForAnalytics(plan),
        charged: isCharged,
      });
      const accountId = getCachedMe(queryClient)?.id;
      if (accountId != null) {
        trackAttributedFeatureSuccess({ accountId, feature: 'voice_note' });
      }
    },
    onError: async (error, { signal }) => {
      if (signal?.aborted === true) {
        markEntitlementsStale(queryClient);
        return;
      }
      // 까닭을 가리기 전에 횟수부터 서버와 맞춘다. 한도에 걸린 답도 남은 횟수를 싣고 온다
      await reflectFeatureQuota(queryClient, parseErrorFeatureQuota(error));
      // 동의 안내는 AI를 요청한 화면이 띄우고, 동의하면 같은 요청을 다시 보낸다
      if (isAiDataSharingConsentRequiredError(error)) {
        markAiDataSharingConsentRequired(queryClient);
        return;
      }

      const cause = getVoicePlanFailure(error);
      trackEvent('voice_plan_failed', { source: toAnalyticsSource('voice-note'), cause });
      // 한도 안내 시트와 실패 안내는 정리를 요청한 화면이 띄운다. 한 오류는 한 곳에서만 보인다(보고는 정리 훅이 한다)
      haptics.notify('error');
    },
    meta: { errorFeedback: false },
  });
}
