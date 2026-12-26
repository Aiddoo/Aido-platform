import {
  useHaptics,
  useIdGenerator,
  useTodoDeletionSession,
} from '@src/bootstrap/providers/di-context';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import type { TodoDeletionTarget } from '@src/features/planning/todo/domains/todo-deletion.model';
import { type Todo, TodoPolicy } from '@src/features/planning/todo/domains/todo.model';
import { TODO_MUTATION_KEYS } from '@src/features/planning/todo/queries/todo-mutation-keys';
import { getNowInstant } from '@src/shared/date/clock';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { onlineManager, useMutation, useMutationState, useQuery } from '@tanstack/react-query';
import { type Dispatch, useEffect, useEffectEvent } from 'react';
import { z } from 'zod';

import { PlanRequestPolicy } from '../domains/plan-request.model';
import { type PlanReviewDraft, PlanReviewDraftPolicy } from '../domains/plan-review-draft.model';
import type { PlannedAction } from '../domains/planned-action.model';
import { QuickVoiceDraftPolicy } from '../domains/quick-voice-draft.model';
import type { Adding, QuickVoiceEvent, QuickVoiceState } from '../domains/quick-voice.model';
import type { AppliedPlanResult } from '../domains/voice-plan.model';
import {
  type AddingProblem,
  getAddingProblem,
  isPlanCategoryMissingError,
} from '../domains/voice.error';
import { useAddSpokenTodosMutationOptions } from '../queries/voice.mutations';
import { sortPlanActionsByGroup } from '../utils/plan-action-group.view-model';
import type { QuickVoiceDraftStore } from './use-quick-voice-draft';

interface UseQuickVoiceAddOptions {
  state: QuickVoiceState;
  send: Dispatch<QuickVoiceEvent>;
  draft: QuickVoiceDraftStore;
  timeZone: string;
}

/** 들은 말이나 나눈 결과를 할 일로 적고, 적은 것을 되돌린다 */
export function useQuickVoiceAdd({ state, send, draft, timeZone }: UseQuickVoiceAddOptions) {
  useAddRequest({ state, send, draft });
  useUndoRequest({ state, send, draft });

  return {
    addSpoken: () => {
      const heard = draft.find();
      if (heard != null) {
        const todo = QuickVoiceDraftPolicy.getSpokenTodo(heard, { timeZone, isWhole: false });
        send({ type: 'add', origin: 'spoken', actions: [todo] });
      }
    },
    /** 나누지 않고 말 전체를 할 일 하나로 적는다. 제목 한도를 넘으면 false다 */
    addAsOne: (): boolean => {
      const heard = draft.find();
      if (heard == null || !QuickVoiceDraftPolicy.isTitleLength(heard)) {
        return false;
      }
      const todo = QuickVoiceDraftPolicy.getSpokenTodo(heard, { timeZone, isWhole: true });
      send({ type: 'add', origin: 'whole', actions: [todo] });
      return true;
    },
    addChosen: (plan: PlanReviewDraft) => {
      const chosen = plan.form.actions.filter(({ isSelected }) => isSelected);
      draft.update((current) => QuickVoiceDraftPolicy.withReviewedPlan(current, plan));
      send({
        type: 'add-chosen',
        plan,
        actions: PlanReviewDraftPolicy.getPlannedActions(chosen),
      });
    },
  };
}

interface UseAddRequestOptions extends Omit<UseQuickVoiceAddOptions, 'timeZone'> {}

interface AddRequest {
  actions: readonly PlannedAction[];
  fallbackCategoryId: number;
}

/** 저장하는 중에 들어설 때 보낸다. 키를 보낸 내용과 함께 먼저 적어 두어, 답을 모르면 다음에 같은 키로 다시 보낸다 */
function useAddRequest({ state, send, draft }: UseAddRequestOptions) {
  const idGenerator = useIdGenerator();
  const haptics = useHaptics();
  const reportUnexpectedError = useReportUnexpectedError('voice');
  const categories = useQuery(useGetTodoCategoriesQueryOptions());
  const { mutateAsync: addTodos } = useMutation(useAddSpokenTodosMutationOptions());

  const fail = (problem: AddingProblem) => {
    // 답을 모르는 요청만 남긴다. 저장되지 않은 것이 분명하면 다음에 새 키로 보낸다
    if (problem !== 'unconfirmed') {
      draft.update((current) => QuickVoiceDraftPolicy.withApplyRequest(current, null));
    }
    haptics.notify('error');
    send({ type: 'add-failed', problem });
  };

  const request = ({ review }: Adding, { actions: chosen, fallbackCategoryId }: AddRequest) => {
    // 고르던 자리에서 카테고리끼리 묶어 보인 순서대로 적는다
    const actions = sortPlanActionsByGroup(chosen, fallbackCategoryId);
    const { idempotencyKey, fingerprint } = PlanRequestPolicy.preparePlanRequest({
      previous: draft.find()?.applyRequest ?? null,
      input: { source: 'quick-voice', actions, fallbackCategoryId },
      createIdempotencyKey: idGenerator.create,
    });
    draft.update((current) =>
      QuickVoiceDraftPolicy.withApplyRequest(current, {
        idempotencyKey,
        fingerprint,
        actions,
        fallbackCategoryId,
        sentAt: getNowInstant(),
        status: 'sent',
      }),
    );
    return addTodos({
      source: 'quick-voice',
      actions,
      fallbackCategoryId,
      skippedCount: review == null ? 0 : review.plan.form.actions.length - actions.length,
      idempotencyKey,
    });
  };

  const handleAdded = ({ review }: Adding, { todos }: AppliedPlanResult) => {
    draft.update((current) => QuickVoiceDraftPolicy.withAdded(current));
    send({ type: 'added', todos, isCharged: review?.isCharged === true });
  };

  /** 카테고리가 지워졌다. 고르던 자리가 있으면 돌아가 바뀐 것을 보이고, 없으면 첫 카테고리로 한 번 다시 보낸다 */
  const recoverCategory = async (adding: Adding) => {
    const { review } = adding;
    const { data } = await categories.refetch();
    const categoryIds = (data?.categories ?? []).map(({ id }) => id);
    const fallbackCategoryId = categoryIds[0];
    draft.update((current) => QuickVoiceDraftPolicy.withApplyRequest(current, null));
    if (fallbackCategoryId == null) {
      fail('refused');
      return;
    }
    const plan =
      review == null ? null : PlanReviewDraftPolicy.withKnownCategories(review.plan, categoryIds);
    if (plan != null && 1 < plan.form.actions.length) {
      draft.update((current) => QuickVoiceDraftPolicy.withReviewedPlan(current, plan));
      send({ type: 'choose-again', plan });
      return;
    }
    const actions =
      plan == null ? adding.actions : PlanReviewDraftPolicy.getPlannedActions(plan.form.actions);
    handleAdded(adding, await request(adding, { actions, fallbackCategoryId }));
  };

  const handleFailure = (error: unknown) => {
    reportUnexpectedError(error);
    fail(getAddingProblem(error));
  };

  const add = useEffectEvent((adding: Adding) => {
    // 답을 모르는 요청을 다시 보낼 때는 카테고리도 그때 것이다. 하나라도 다르면 두 번 적힌다
    const fallbackCategoryId =
      draft.find()?.applyRequest?.fallbackCategoryId ??
      TodoCategoryPolicy.findInitialCategoryId(categories.data?.categories ?? [], null);
    if (fallbackCategoryId == null || !onlineManager.isOnline()) {
      const isEarlierUnconfirmed = draft.find()?.applyRequest != null;
      fail(isEarlierUnconfirmed ? 'unconfirmed' : 'not-sent');
      return;
    }
    request(adding, { actions: adding.actions, fallbackCategoryId })
      .then((applied) => handleAdded(adding, applied))
      .catch((error: unknown) =>
        isPlanCategoryMissingError(error)
          ? recoverCategory(adding).catch(handleFailure)
          : handleFailure(error),
      );
  });

  const adding = state.status === 'adding' ? state.adding : null;

  useEffect(() => {
    if (adding != null) {
      add(adding);
    }
  }, [adding]);
}

const writtenTodoSchema = z.object({ todoId: z.number() });

/** 되돌리기는 적은 할 일을 바로 지운다. 그 사이 고치거나 끝낸 할 일은 지우지 않게 되돌리기를 닫는다 */
function useUndoRequest({ state, send, draft }: UseAddRequestOptions) {
  const todoDeletionSession = useTodoDeletionSession();
  const addedTodos = state.status === 'added' ? state.todos : null;
  const isUndoing = state.status === 'added' && state.undo === 'sending';

  const endUndo = () => {
    draft.discard();
    send({ type: 'dismiss' });
  };

  const isRewritten = useMutationState({
    filters: { mutationKey: TODO_MUTATION_KEYS.listWrites(), status: 'pending' },
    select: ({ state: { variables } }) => writtenTodoSchema.safeParse(variables).data?.todoId,
  }).some((writtenId) => addedTodos?.some(({ id }) => id === writtenId));

  const handleRewritten = useEffectEvent(endUndo);

  useEffect(() => {
    if (isRewritten && !isUndoing) {
      handleRewritten();
    }
  }, [isRewritten, isUndoing]);

  const handleListDeletion = useEffectEvent(() => {
    if (addedTodos != null && !isUndoing) {
      endUndo();
    }
  });

  // 목록에서 할 일을 지우면 그 되돌리기 알림이 뜬다. 되돌리기를 두 곳에 보이지 않는다
  useEffect(
    () =>
      todoDeletionSession.subscribe(({ type }) => {
        if (type === 'held') {
          handleListDeletion();
        }
      }),
    [todoDeletionSession],
  );

  const undo = useEffectEvent(async (todos: readonly Todo[]) => {
    const isDeleted = await todoDeletionSession.deleteNow(todos.map(toDeletionTarget));
    if (!isDeleted) {
      send({ type: 'undo-failed' });
      return;
    }
    const heard = draft.find();
    if (heard?.isCharged === true) {
      // 다시 적을 때 옛 키를 쓰면 서버가 지운 할 일을 그대로 돌려준다
      draft.update((current) => QuickVoiceDraftPolicy.withApplyRequest(current, null));
    } else {
      draft.discard();
    }
    send({ type: 'undone' });
  });

  useEffect(() => {
    if (isUndoing && addedTodos != null) {
      undo(addedTodos);
    }
  }, [isUndoing, addedTodos]);
}

function toDeletionTarget(todo: Todo): TodoDeletionTarget {
  return TodoPolicy.isRecurringTodo(todo)
    ? { kind: 'todo', todo, scope: 'ALL' }
    : { kind: 'todo', todo };
}
