import { useIdGenerator } from '@src/bootstrap/providers/di-context';
import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';

import { createPreparedPlanRequest, type PlanRequestKey } from '../domains/plan-request.model';
import {
  createDraftVoicePlan,
  type PlanReviewDraft,
  PlanReviewDraftPolicy,
} from '../domains/plan-review-draft.model';
import { PlannedActionPolicy, type PlannedTodo } from '../domains/planned-action.model';
import {
  type AppliedPlanResult,
  type TodoPlan,
  VoicePlanPolicy,
} from '../domains/voice-plan.model';
import { isPlanApplyRefusedError, isPlanKeyConflictError } from '../domains/voice.error';
import { useApplyActionPlanMutationOptions } from '../queries/voice.mutations';
import { sortPlanActionsByGroup } from '../utils/plan-action-group.view-model';

/** 보내는 저장 요청. 앱이 꺼진 뒤에도 보낸 그대로 다시 보낼 수 있게 카드와 카테고리를 함께 든다 */
interface SentPlanApplyRequest extends PlanRequestKey {
  actions: readonly PlannedTodo[];
  fallbackCategoryId: number;
}

interface PlanApplyRequestStore {
  find: () => PlanRequestKey | null;
  save: (request: SentPlanApplyRequest | null) => void;
  /** 서버가 거절해 저장되지 않은 것이 분명하다 */
  markRefused?: () => void;
}

interface UsePlanApplyOptions {
  plan: Pick<TodoPlan, 'planId' | 'source'>;
  fallbackCategoryId: number;
  /** 저장 요청의 키를 화면 밖에 남길 곳. 없으면 이 화면이 떠 있는 동안만 기억한다 */
  requestStore?: PlanApplyRequestStore;
  /** 저장이 끝났다. 화면이 내려간 뒤에 응답이 와도 불리므로 저장 표시를 여기서 남긴다 */
  onSaved?: (saved: Pick<AppliedPlanResult, 'todos'>) => void;
  /** 화면이 떠 있을 때 저장이 끝났다. 초안 정리와 화면 닫기는 화면이 맡는다 */
  onApplied?: () => void;
}

interface PlanApply {
  apply: (draft: PlanReviewDraft) => void;
  isPending: boolean;
  /** 성공하면 키를 잊어 같은 카드를 다시 보내면 또 저장된다. 시트가 내려가거나 화면이 바뀌는 동안 카드가 남아 있으니 그동안 막는다 */
  isApplied: boolean;
}

/** 고른 카드를 저장한다. 같은 카드를 다시 보내도 두 번 저장되지 않게 요청 키를 기억한다 */
export function usePlanApply({
  plan,
  fallbackCategoryId,
  requestStore,
  onApplied,
  ...mutationOptions
}: UsePlanApplyOptions): PlanApply {
  const idGenerator = useIdGenerator();
  const applyMutation = useMutation(useApplyActionPlanMutationOptions(mutationOptions));
  const memoryRequestRef = useRef<PlanRequestKey | null>(null);

  // 두 번 보내지 않게 막는 일은 부르는 쪽이 한다: 같은 프레임의 탭은 `useSingleTap`, 응답 대기와 성공 뒤는 버튼의 `isPending || isApplied`
  const apply = (draft: PlanReviewDraft) => {
    const selected = sortPlanActionsByGroup(
      VoicePlanPolicy.getSelectedActions(
        createDraftVoicePlan(plan, draft),
        PlanReviewDraftPolicy.getSelection(draft),
      ),
      fallbackCategoryId,
    );
    const input = {
      source: plan.source,
      actions: selected.map((todo) => PlannedActionPolicy.getIdentity(todo)),
      fallbackCategoryId,
    };
    // 같은 카드를 다시 보내면 처음 키를 다시 써 두 번 저장되지 않고, 고쳐서 보내면 새 키를 쓴다
    const { idempotencyKey, fingerprint } = createPreparedPlanRequest({
      // 기기에 쓰지 못했어도 이 화면이 떠 있는 동안은 보낸 키를 기억한다
      previous: requestStore?.find() ?? memoryRequestRef.current,
      input,
      createIdempotencyKey: idGenerator.create,
    });
    const rememberRequest = (request: SentPlanApplyRequest | null) => {
      memoryRequestRef.current = request;
      requestStore?.save(request);
    };
    rememberRequest({ idempotencyKey, fingerprint, actions: selected, fallbackCategoryId });

    applyMutation.mutate(
      {
        source: plan.source,
        actions: selected,
        fallbackCategoryId,
        skippedCount: draft.form.actions.length - selected.length,
        idempotencyKey,
      },
      {
        onSuccess: () => {
          memoryRequestRef.current = null;
          onApplied?.();
        },
        // 같은 키로 다른 내용을 보낸 경우처럼 키를 바꿔야 하면 다음에 새 키로 보낸다. 고친 카드는 그대로 남는다
        onError: (error) => {
          if (isPlanKeyConflictError(error)) {
            rememberRequest(null);
          } else if (isPlanApplyRefusedError(error)) {
            requestStore?.markRefused?.();
          }
        },
      },
    );
  };

  return { apply, isPending: applyMutation.isPending, isApplied: applyMutation.isSuccess };
}
