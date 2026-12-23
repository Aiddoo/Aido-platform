import { useHaptics, useTodoApi } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { emitTodoCreated } from '@src/core/events/todo-created';
import { getCachedMe } from '@src/features/identity/user/queries/user-cache';
import { useTrack } from '@src/shared/analytics';
import { t } from '@src/shared/i18n';
import { useAppToast } from '@src/shared/ui';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';

import { TodoOverviewPolicy } from '../domains/todo-overview.model';
import { findTodoBatchRejection, isTodoBatchRejection } from '../domains/todo.error';
import type { TodoComposerFormValues } from '../schemas/todo-form.schema';
import type { TodoComposition } from '../schemas/todo-request.schema';
import { toTodoCreatedMetrics } from '../utils/todo-analytics';
import { setTodoOverviewInCache, settleTodoBatchWrite } from './todo-cache';
import { TODO_MUTATION_KEYS } from './todo-mutation-keys';

export interface CreateTodoBatchVariables {
  /** 만들기 시도 하나에 하나다. 실패해 다시 보낼 때도 같은 값이라 중복이 생기지 않는다 */
  requestId: string;
  todos: readonly {
    values: TodoComposerFormValues;
    subTodoTitles: readonly string[];
    composition: TodoComposition;
  }[];
}

export function useCreateTodoBatchMutationOptions() {
  const haptics = useHaptics();
  const todoApi = useTodoApi();
  const { trackEvent, trackAttributedFeatureSuccess } = useTrack();
  const queryClient = useQueryClient();
  const toast = useAppToast();

  return mutationOptions({
    // 연결이 없을 때 요청을 쥐고 기다리면 확인 다이얼로그가 스피너만 돈다. 바로 실패해 다시 누르게 한다
    networkMode: 'always',
    mutationKey: TODO_MUTATION_KEYS.batchCreate(),
    mutationFn: async (variables: CreateTodoBatchVariables) =>
      unwrap(await todoApi.createTodoBatch(variables)),
    onSuccess: (_todos, { todos }) => {
      setTodoOverviewInCache(queryClient, (overview) =>
        TodoOverviewPolicy.withTodoCreated(overview),
      );
      emitTodoCreated();
      for (const { values, composition } of todos) {
        trackEvent('todo_created', toTodoCreatedMetrics(values, composition));
      }
      trackEvent('todo_batch_created', { todo_count: todos.length });
      const accountId = getCachedMe(queryClient)?.id;
      if (accountId != null) {
        trackAttributedFeatureSuccess({ accountId, feature: 'todo_creation' });
      }
    },
    onError: (error) => {
      const rejection = findTodoBatchRejection(error);
      if (rejection == null) {
        return;
      }
      haptics.notify('error');
      if (rejection.isCategoryFull) {
        toast.error(t('todo:toast.categoryLimitReached'));
        return;
      }
      toast.error(t('todo:toast.batchRejected.title', { position: rejection.position }), {
        description: t('todo:toast.batchRejected.description'),
      });
    },
    // 줄마다 날짜와 반복이 달라 바뀐 날짜를 모두 모른다
    onSettled: (_todos, error) => {
      if (error == null) {
        settleTodoBatchWrite(queryClient);
      }
    },
    meta: {
      errorFeedback: {
        feature: 'todo',
        fallbackKey: 'todo:toast.saveFailed',
        describe: () => t('todo:toast.inputKept'),
        isHandledByFeature: isTodoBatchRejection,
      },
    },
  });
}
