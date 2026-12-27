import { useTodoCategoryApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { isLimitedFeatureError } from '@src/features/billing/subscription/domains/entitlement.error';
import { invalidateEntitlements } from '@src/features/billing/subscription/queries/entitlement-cache';
import { getCachedMe } from '@src/features/identity/user/queries/user-cache';
import {
  invalidateCategorizedTodos,
  invalidateTodoDependentQueries,
  invalidateWidgetSummary,
} from '@src/features/planning/todo/queries/todo-cache';
import { useTrack } from '@src/shared/analytics';
import { t } from '@src/shared/i18n';
import { isLastMutation } from '@src/shared/query/is-last-mutation';
import { useAppToast } from '@src/shared/ui';
import { createOptimisticId } from '@src/shared/utils/create-optimistic-id';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';
import { pick } from 'es-toolkit';

import { TodoCategoriesPolicy, type TodoCategoryWithCount } from '../domains/todo-categories.model';
import type {
  TodoCategoryDeletionPlan,
  TodoCategoryDeletionResult,
} from '../domains/todo-category-deletion.model';
import {
  isDeletionPreviewOutdatedError,
  isDuplicateCategoryNameError,
} from '../domains/todo-category.error';
import { TodoCategoryPolicy } from '../domains/todo-category.model';
import type {
  TodoCategoryChange,
  TodoCategoryCreation,
  TodoCategoryReorder,
} from '../schemas/todo-category-request.schema';
import {
  getCategoryDeletedTodoHandling,
  getCategoryUpdatedField,
  toCategoryColorParam,
  toTodoCountBucket,
} from '../utils/todo-category-analytics';
import {
  beginTodoCategoryWrite,
  settleTodoCategoryCreation,
  getCachedTodoCategories,
  invalidateDeletionPreview,
  invalidateTodoCategories,
  type OptimisticTodoCategoryWithCount,
  removeDeletedCategory,
  settleTodoCategoryChange,
  setTodoCategoriesInCache,
} from './todo-category-cache';
import { TODO_CATEGORY_MUTATION_KEYS } from './todo-category-mutation-keys';

export function useCreateTodoCategoryMutationOptions() {
  const todoCategoryApi = useTodoCategoryApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();
  const toast = useAppToast();

  return mutationOptions({
    // 연결이 없을 때 요청을 쥐고 기다리면 저장 시트가 스피너만 돈다. 바로 실패해 입력값을 지킨다
    networkMode: 'always',
    mutationKey: TODO_CATEGORY_MUTATION_KEYS.writes(),
    mutationFn: async (input: TodoCategoryCreation) =>
      unwrap(await todoCategoryApi.createCategory(input)),
    onMutate: async (input) => {
      const needsRefetch = await beginTodoCategoryWrite(queryClient);

      const optimisticCategory: OptimisticTodoCategoryWithCount = {
        id: createOptimisticId(),
        name: input.name,
        color: input.color,
        icon: input.icon ?? null,
        sortOrder: TodoCategoryPolicy.calculateNextSortOrder(
          getCachedTodoCategories(queryClient)?.categories ?? [],
        ),
        todoCount: 0,
        optimistic: true,
      };

      setTodoCategoriesInCache(queryClient, (result) =>
        TodoCategoriesPolicy.withCategoryAdded(result, optimisticCategory),
      );

      return { optimisticCategoryId: optimisticCategory.id, needsRefetch };
    },
    onSuccess: (savedCategory, variables, { optimisticCategoryId }) => {
      setTodoCategoriesInCache(queryClient, (result) =>
        TodoCategoriesPolicy.withCategorySaved(result, optimisticCategoryId, savedCategory),
      );
      toast.success(t('todo:toast.categoryAdded'));
      trackEvent('category_created', { color: toCategoryColorParam(variables.color) });
    },
    onError: (_error, _variables, context) => {
      if (context != null) {
        setTodoCategoriesInCache(queryClient, (result) =>
          TodoCategoriesPolicy.withCategoryRemoved(result, context.optimisticCategoryId),
        );
      }
    },
    // 응답으로 임시 행을 이미 바꿨다. 기다리면 저장한 시트가 목록을 다시 받을 때까지 닫히지 않는다
    onSettled: (_data, error, _variables, context) => {
      if (error == null) {
        // 카테고리 수가 한도(TODO_CATEGORY)를 쓰므로 남은 개수를 다시 받는다
        invalidateEntitlements(queryClient);
      }
      settleTodoCategoryCreation(queryClient, {
        needsRefetch: error != null || context?.needsRefetch === true,
      });
    },
    meta: {
      errorFeedback: {
        feature: 'todo',
        fallbackKey: 'todo:toast.categoryAddFailed',
        // 카테고리 한도는 시트의 한도 게이트가 프리미엄 안내 시트로, 겹친 이름은 이름 칸이 안내한다
        isHandledByFeature: (error) =>
          isLimitedFeatureError(error) || isDuplicateCategoryNameError(error),
      },
    },
  });
}

interface UpdateTodoCategoryVariables {
  id: number;
  input: TodoCategoryChange;
}

export function useUpdateTodoCategoryMutationOptions() {
  const todoCategoryApi = useTodoCategoryApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();
  const toast = useAppToast();

  return mutationOptions({
    // 오프라인에 멈추면 시트가 잠긴 채 남고 연결되는 순간 이름·색·그림이 바뀐다. 바로 실패해 되돌린다
    networkMode: 'always',
    mutationKey: TODO_CATEGORY_MUTATION_KEYS.writes(),
    mutationFn: async ({ id, input }: UpdateTodoCategoryVariables) =>
      unwrap(await todoCategoryApi.updateCategory(id, input)),
    onMutate: async ({ id, input }) => {
      const needsRefetch = await beginTodoCategoryWrite(queryClient);

      const previous = TodoCategoryPolicy.findCategory(
        getCachedTodoCategories(queryClient)?.categories ?? [],
        id,
      );

      setTodoCategoriesInCache(queryClient, (result) =>
        TodoCategoriesPolicy.withCategoryChanged(result, id, input),
      );

      return { previous, needsRefetch };
    },
    onSuccess: (savedCategory, variables, { previous, needsRefetch }) => {
      settleTodoCategoryChange(queryClient, { saved: savedCategory, needsRefetch });
      toast.success(t('todo:toast.categoryUpdated'));
      trackEvent('category_updated', {
        field: getCategoryUpdatedField(previous, variables.input),
      });
    },
    // 목록을 통째로 되돌리면 그사이 바뀐 할 일 수와 다른 카테고리 변경을 지운다. 이 카테고리의 이름·색·그림만 되돌린다
    onError: (_error, { id }, context) => {
      const previous = context?.previous;
      if (previous != null) {
        setTodoCategoriesInCache(queryClient, (result) =>
          TodoCategoriesPolicy.withCategoryChanged(
            result,
            id,
            pick(previous, ['name', 'color', 'icon']),
          ),
        );
      }
    },
    // 기다리면 저장한 시트가 목록을 다시 받을 때까지 닫히지 않는다
    onSettled: (_data, error) => {
      if (error == null) {
        // 할 일 행·달력 점·할 일 상세가 카테고리 이름·색·그림을 함께 보여 준다
        invalidateCategorizedTodos(queryClient);
        return;
      }
      if (isLastMutation(queryClient, TODO_CATEGORY_MUTATION_KEYS.writes())) {
        invalidateTodoCategories(queryClient);
      }
    },
    meta: {
      errorFeedback: {
        feature: 'todo',
        fallbackKey: 'todo:toast.categoryUpdateFailed',
        isHandledByFeature: isDuplicateCategoryNameError,
      },
    },
  });
}

interface DeleteTodoCategoryVariables {
  id: number;
  deletion: TodoCategoryDeletionPlan;
}

function getCategoryDeletedMessage(
  deletionResult: TodoCategoryDeletionResult,
  categories: readonly TodoCategoryWithCount[],
  categoryId: number,
) {
  if (deletionResult.todoCount === 0) {
    return t('todo:toast.categoryDeleted');
  }

  const moveTarget =
    deletionResult.moveToCategoryId == null
      ? null
      : TodoCategoryPolicy.findCategory(categories, deletionResult.moveToCategoryId);
  const category = TodoCategoryPolicy.findCategory(categories, categoryId);

  if (deletionResult.todoHandling === 'move' && moveTarget != null) {
    return t('todo:toast.categoryTodosMoved', {
      count: deletionResult.todoCount,
      name: moveTarget.name,
    });
  }
  if (deletionResult.todoHandling === 'delete' && category != null) {
    return t('todo:toast.categoryDeletedWithTodos', {
      count: deletionResult.todoCount,
      name: category.name,
    });
  }

  return t('todo:toast.categoryDeleted');
}

export function useDeleteTodoCategoryMutationOptions() {
  const todoCategoryApi = useTodoCategoryApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();
  const toast = useAppToast();

  return mutationOptions({
    mutationKey: TODO_CATEGORY_MUTATION_KEYS.deleteTodoCategory(),
    // 오프라인에 멈춰 두면 삭제 중 표시가 끝나지 않는다. 바로 실패해 시트를 그대로 두고 알린다
    networkMode: 'always',
    mutationFn: async ({ id, deletion }: DeleteTodoCategoryVariables) =>
      unwrap(await todoCategoryApi.deleteCategory(id, deletion)),
    // 되돌릴 수 없는 삭제라 목록에서 미리 빼지 않고, 결과 안내에 쓸 이름만 지우기 전 목록에서 잡아 둔다
    onMutate: () => ({ categories: getCachedTodoCategories(queryClient)?.categories ?? [] }),
    onSuccess: async (deletionResult, { id, deletion }, context) => {
      trackEvent('category_deleted', {
        todo_handling: getCategoryDeletedTodoHandling(deletion),
        todo_count_bucket: toTodoCountBucket(deletionResult.todoCount),
      });
      // 응답으로 목록을 고쳐(옮긴 곳 개수 포함) 시트가 다시 받기를 기다리지 않고 닫힌다
      await removeDeletedCategory(queryClient, { categoryId: id, deletionResult });
      toast.success(getCategoryDeletedMessage(deletionResult, context.categories, id));
    },
    onError: (error, { id }) => {
      if (isDeletionPreviewOutdatedError(error)) {
        invalidateDeletionPreview(queryClient, { categoryId: id });
      }
    },
    // 기다리면 지운 뒤 시트가 할 일을 다시 받을 때까지 닫히지 않는다
    onSettled: (_deletionResult, error) => {
      if (error != null) {
        invalidateTodoCategories(queryClient);
        return;
      }
      // 할 일이 옮겨지거나 지워져 어느 날짜·상세가 바뀌었는지 모르고, 카테고리 목록은 응답으로 고쳐 다시 받지 않는다
      invalidateCategorizedTodos(queryClient);
      invalidateTodoDependentQueries(queryClient);
      // 카테고리 수가 한도(TODO_CATEGORY)를 돌려받으므로 남은 개수를 다시 받는다
      invalidateEntitlements(queryClient);
    },
    meta: { errorFeedback: { feature: 'todo', fallbackKey: 'todo:toast.categoryDeleteFailed' } },
  });
}

interface ReorderTodoCategoryVariables {
  id: number;
  input: TodoCategoryReorder;
}

export function useReorderTodoCategoryMutationOptions() {
  const todoCategoryApi = useTodoCategoryApi();
  const queryClient = useQueryClient();
  const { trackEvent, trackAttributedFeatureSuccess } = useTrack();

  return mutationOptions({
    mutationKey: TODO_CATEGORY_MUTATION_KEYS.reorderTodoCategory(),
    // 저장하는 동안 목록이 끌기 전 순서를 붙잡는다. 오프라인에 멈춰 두면 연결될 때까지 묶이니 바로 실패해 제자리로 돌리고 알린다
    networkMode: 'always',
    mutationFn: async ({ id, input }: ReorderTodoCategoryVariables) =>
      unwrap(await todoCategoryApi.reorderCategory(id, input)),
    onSuccess: () => {
      trackEvent('category_reordered', { source: 'settings' });
      const accountId = getCachedMe(queryClient)?.id;
      if (accountId != null) {
        trackAttributedFeatureSuccess({ accountId, feature: 'category_reorder' });
      }
    },
    // 성공하면 서버 순서를, 실패하면 끌기 전 순서를 받아 화면이 붙잡은 순서를 놓는다. 위젯 요약도 카테고리 순서로 그린다
    onSettled: (_data, error) => {
      if (error == null) {
        invalidateWidgetSummary(queryClient);
      }
      // 기다리지 않으면 이어 옮길 때 앞 재조회가 늦게 와 앞 순서가 잠깐 보인다
      return invalidateTodoCategories(queryClient);
    },
    meta: { errorFeedback: { feature: 'todo', fallbackKey: 'todo:toast.reorderFailed' } },
  });
}
