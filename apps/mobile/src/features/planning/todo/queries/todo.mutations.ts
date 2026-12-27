import { useHaptics, useTodoApi, useTodoHighlightStore } from '@src/bootstrap/providers/di-context';
import { unwrap } from '@src/core/errors/result';
import { emitTodoCompletionChanged } from '@src/core/events/todo-completion-changed';
import { emitTodoCreated } from '@src/core/events/todo-created';
import { getCachedMe } from '@src/features/identity/user/queries/user-cache';
import { invalidateWeeklyAchievements } from '@src/features/insights/achievement/queries/achievement-cache';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import {
  changeCachedCategoryTodoCount,
  getCachedTodoCategories,
  invalidateTodoCategories,
} from '@src/features/planning/category/queries/todo-category-cache';
import { useTrack } from '@src/shared/analytics';
import { getIsoWeekYear, type DateKey } from '@src/shared/date/date-key';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { t } from '@src/shared/i18n';
import { isLastMutation } from '@src/shared/query/is-last-mutation';
import { useAppToast } from '@src/shared/ui';
import { createOptimisticId } from '@src/shared/utils/create-optimistic-id';
import { mutationOptions, useQueryClient } from '@tanstack/react-query';
import { pick } from 'es-toolkit';

import { TodoListPolicy } from '../domains/todo-list.model';
import { TodoOverviewPolicy } from '../domains/todo-overview.model';
import type { TodoUpdateScope } from '../domains/todo-repeat.model';
import { createTodoDateSpan, TodoSchedulePolicy } from '../domains/todo-schedule.model';
import { isTodoSeriesFailure } from '../domains/todo-series.error';
import { isCategoryTodoLimitError } from '../domains/todo.error';
import { type Todo, type TodoFieldChanges, TodoPolicy } from '../domains/todo.model';
import { toTodoPreferenceMetrics } from '../schemas/todo-analytics-payload.schema';
import type { TodoComposerFormValues } from '../schemas/todo-form.schema';
import type {
  TodoCategoryMove,
  TodoCompletionChange,
  TodoComposition,
  TodoReorder,
  TodoScheduleChange,
} from '../schemas/todo-request.schema';
import type { TodoSeriesEditOptions } from '../schemas/todo-series-request.schema';
import { toTodoCreatedMetrics, toTodoEditedFields } from '../utils/todo-analytics';
import {
  appendTodoToList,
  beginTodoWrite,
  findCachedTodo,
  getCachedTodoDateSpan,
  getCachedTodoListByDate,
  getTodoOverviewFilters,
  getTodoDetailsFilter,
  invalidateTodoDependentQueries,
  invalidateTodos,
  type OptimisticTodo,
  removeTodoFromList,
  saveCreatedTodo,
  settleTodoEdit,
  settleTodoReorder,
  settleTodoSeriesWrite,
  settleTodoWrite,
  syncDailyCompletionWithList,
  updateCachedTodo,
  updateCachedTodoList,
  setTodoOverviewInCache,
} from './todo-cache';
import { TODO_MUTATION_KEYS } from './todo-mutation-keys';
import { useTodoSeriesFailureFeedback } from './todo-series.mutations';

export interface ToggleTodoVariables {
  todoId: number;
  body: TodoCompletionChange;
  /** 체크한 목록의 날짜. 여러 날 할 일은 시작일이 아니라 보고 있는 날짜 목록을 고친다 */
  date: DateKey;
}

export function useToggleTodoMutationOptions() {
  const todoApi = useTodoApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();
  const todayKey = useTodayKey();

  return mutationOptions({
    // 응답까지 이 체크박스가 꺼진다. 오프라인에 멈춰 두면 연결될 때까지 꺼진 채 남으니 바로 실패해 되돌리고 알린다
    networkMode: 'always',
    mutationKey: TODO_MUTATION_KEYS.completionWrites(),
    mutationFn: async ({ todoId, body }: ToggleTodoVariables) => {
      const result = await todoApi.toggleTodoComplete(todoId, body);
      return unwrap(result);
    },
    onMutate: async ({ todoId, body, date }) => {
      const ticket = await beginTodoWrite(queryClient, {
        date,
        todoId,
        isCompletionAffected: true,
      });
      const span = getCachedTodoDateSpan(queryClient, { date, todoId });
      updateCachedTodo(queryClient, { date, todoId }, (todo) =>
        TodoPolicy.withCompleted(todo, body.completed),
      );
      syncDailyCompletionWithList(queryClient, { date });

      return { ticket, span };
    },
    onSuccess: (saved, variables) => {
      const target = { date: variables.date, todoId: variables.todoId };
      // 앞 체크의 응답은 뒤 체크를 덮지 않게 마지막만, 값이 같으면 쓰지 않는다(쓰면 제목 저장이 남긴 낡음 표시가 지워진다)
      if (
        isLastMutation(queryClient, TODO_MUTATION_KEYS.listWrites()) &&
        findCachedTodo(queryClient, target)?.completed !== saved.completed
      ) {
        updateCachedTodo(queryClient, target, (todo) =>
          TodoPolicy.withCompleted(todo, saved.completed),
        );
        syncDailyCompletionWithList(queryClient, { date: variables.date });
      }
      trackEvent('todo_completed', {
        todo_id: variables.todoId,
        is_completed: variables.body.completed,
      });
      emitTodoCompletionChanged({ isCompleted: variables.body.completed });
      if (!variables.body.completed) {
        return;
      }
      setTodoOverviewInCache(queryClient, (overview) =>
        TodoOverviewPolicy.withTodoCompleted(overview),
      );
    },
    onError: (_error, { todoId, body, date }) => {
      // 완료 여부만 되돌려 같은 할 일의 서브투두 변경은 지키게 한다
      updateCachedTodo(queryClient, { date, todoId }, (todo) =>
        TodoPolicy.withCompleted(todo, !body.completed),
      );
      syncDailyCompletionWithList(queryClient, { date });
    },
    onSettled: (_data, error, { todoId, body, date }, context) => {
      // 주간 달성(목록·상세)은 서버가 주간 알림 때 저장한 값이라 할 일을 바꿔도 바로 다시 계산되지 않는다. 지우기·일정 옮기기도 다시 받지 않는다
      if (date < todayKey) {
        invalidateWeeklyAchievements(queryClient, { year: getIsoWeekYear(date) });
      }
      invalidateTodoDependentQueries(queryClient);
      settleTodoWrite(queryClient, {
        date,
        todoId,
        span: context?.span ?? { startDate: date, endDate: date },
        isCompletionAffected: true,
        hasFailed: error != null,
        ticket: context?.ticket,
        extra: [
          getTodoDetailsFilter({ todoId }),
          // 완료를 풀면 완료한 할 일이 하나도 남지 않았는지 서버만 안다
          ...(body.completed ? [] : getTodoOverviewFilters()),
        ],
      });
    },
    meta: { errorFeedback: { feature: 'todo', fallbackKey: 'todo:toast.todoToggleFailed' } },
  });
}

export interface ChangeTodoCategoryVariables {
  todoId: number;
  input: TodoCategoryMove;
  scope?: TodoUpdateScope;
}

export function useChangeTodoCategoryMutationOptions() {
  const todoApi = useTodoApi();
  const queryClient = useQueryClient();
  const showTodoSeriesFailure = useTodoSeriesFailureFeedback();
  const todoHighlightStore = useTodoHighlightStore();
  const { trackEvent } = useTrack();

  return mutationOptions({
    // 오프라인에 멈춰 두면 카테고리 변경 버튼이 로딩만 돈다. 바로 실패해 안내한다
    networkMode: 'always',
    // 저장을 기다리는 시트라 낙관적으로 쓰지 않는다. 다른 체크의 낙관적 값을 재조회로 덮지 않게 같은 키로 센다
    mutationKey: TODO_MUTATION_KEYS.listWrites(),
    mutationFn: async ({ todoId, input, scope }: ChangeTodoCategoryVariables) => {
      const result = await todoApi.changeTodoCategory(todoId, input, scope);
      return unwrap(result);
    },
    onMutate: ({ todoId }) => ({ before: findCachedTodo(queryClient, { todoId }) }),
    onSuccess: (_saved, variables) => {
      todoHighlightStore.highlight(variables.todoId);
      trackEvent('todo_edited', { todo_id: variables.todoId, field: 'categoryId' });
      if (variables.scope != null) {
        trackEvent('todo_series_edited', { scope: variables.scope });
      }
    },
    onError: (error) => {
      showTodoSeriesFailure(error);
    },
    onSettled: (saved, _error, { scope }, context) => {
      if (saved == null) {
        return;
      }
      // 이후 회차까지 바꾸면 바뀐 날짜를 몰라 넓게 맞춘다
      if (scope == null) {
        settleTodoEdit(queryClient, { before: context?.before ?? null, after: saved });
      } else {
        settleTodoSeriesWrite(queryClient);
      }
    },
    meta: {
      errorFeedback: {
        feature: 'todo',
        fallbackKey: 'todo:toast.todoCategoryChangeFailed',
        isHandledByFeature: isTodoSeriesFailure,
      },
    },
  });
}

interface ReorderTodoVariables {
  todoId: number;
  input: TodoReorder;
  /** 옮긴 목록의 날짜. 여러 날 할 일은 시작일이 아니라 보고 있는 날짜 목록을 고친다 */
  date: DateKey;
  /** 옮긴 카테고리의 할 일을 새 순서로. 서버에는 옮긴 자리만 보낸다 */
  todoIds: readonly number[];
}

export function useReorderTodoMutationOptions() {
  const todoApi = useTodoApi();
  const queryClient = useQueryClient();
  const { trackEvent, trackAttributedFeatureSuccess } = useTrack();

  return mutationOptions({
    // 저장하는 동안 목록이 끌기 전 순서를 붙잡는다. 오프라인에 멈춰 두면 연결될 때까지 묶이니 바로 실패해 제자리로 돌리고 알린다
    networkMode: 'always',
    mutationKey: TODO_MUTATION_KEYS.listWrites(),
    mutationFn: async ({ todoId, input }: ReorderTodoVariables) => {
      const result = await todoApi.reorderTodo(todoId, input);
      return unwrap(result);
    },
    onMutate: async ({ date, todoIds }) => {
      await beginTodoWrite(queryClient, { date, isCompletionAffected: false });
      // 옮긴 카테고리의 순서만 기억한다. 되돌릴 때 그 사이 다른 카테고리에서 옮긴 순서를 덮지 않는다
      const previousIds = getCachedTodoListByDate(queryClient, { date })
        ?.todos.map((todo) => todo.id)
        .filter((id) => todoIds.includes(id));
      updateCachedTodoList(queryClient, { date }, (list) =>
        TodoListPolicy.withTodosOrdered(list, todoIds),
      );

      return { previousIds };
    },
    onSuccess: () => {
      trackEvent('todo_reordered', { source: 'feed' });
      const accountId = getCachedMe(queryClient)?.id;
      if (accountId != null) {
        trackAttributedFeatureSuccess({ accountId, feature: 'todo_reorder' });
      }
    },
    onError: (_error, { date }, context) => {
      const previousIds = context?.previousIds;
      if (previousIds != null) {
        updateCachedTodoList(queryClient, { date }, (list) =>
          TodoListPolicy.withTodosOrdered(list, previousIds),
        );
      }
    },
    onSettled: (_data, _error, { todoId }) => {
      settleTodoReorder(queryClient, { todoId });
    },
    meta: { errorFeedback: { feature: 'todo', fallbackKey: 'todo:toast.reorderFailed' } },
  });
}

export interface UpdateTodoScheduleVariables {
  todoId: number;
  input: TodoScheduleChange;
  scope?: TodoUpdateScope;
}

/** 저장하면 그 줄만 밝힌다. 날짜를 옮겨 줄이 사라지는 곳은 `useMoveTodoMutationOptions`로 옮긴 곳과 되돌리기를 알린다 */
export function useUpdateTodoScheduleMutationOptions() {
  const todoApi = useTodoApi();
  const queryClient = useQueryClient();
  const showTodoSeriesFailure = useTodoSeriesFailureFeedback();
  const todoHighlightStore = useTodoHighlightStore();
  const { trackEvent } = useTrack();

  return mutationOptions({
    // 오프라인에 멈추면 저장 중인 시트가 잠긴 채 남고 연결되는 순간 일정이 바뀐다. 바로 실패해 안내한다
    networkMode: 'always',
    // 저장을 기다리는 시트라 낙관적으로 쓰지 않는다. 다른 체크의 낙관적 값을 재조회로 덮지 않게 같은 키로 센다
    mutationKey: TODO_MUTATION_KEYS.listWrites(),
    mutationFn: async ({ todoId, input, scope }: UpdateTodoScheduleVariables) => {
      const result = await todoApi.updateTodoSchedule(todoId, input, scope);
      return unwrap(result);
    },
    onMutate: ({ todoId }) => ({ before: findCachedTodo(queryClient, { todoId }) }),
    onSuccess: (saved, { scope, input, todoId }) => {
      if ('reminderMinutes' in input) {
        trackEvent('todo_edited', {
          todo_id: todoId,
          field: 'reminderMinutes',
          ...toTodoPreferenceMetrics(saved),
        });
      }
      todoHighlightStore.highlight(todoId);
      if (scope != null) {
        trackEvent('todo_series_edited', { scope });
      }
    },
    onError: (error) => {
      showTodoSeriesFailure(error);
    },
    onSettled: (saved, _error, { scope }, context) => {
      if (saved == null) {
        return;
      }
      // 이후 회차까지 옮기면 바뀐 날짜를 몰라 넓게 맞춘다
      if (scope == null) {
        settleTodoEdit(queryClient, { before: context?.before ?? null, after: saved });
      } else {
        settleTodoSeriesWrite(queryClient);
      }
    },
    meta: {
      errorFeedback: {
        feature: 'todo',
        fallbackKey: 'todo:toast.scheduleUpdateFailed',
        isHandledByFeature: isTodoSeriesFailure,
      },
    },
  });
}

interface RestoreTodoScheduleVariables {
  /** 옮기기 전 값 */
  before: Todo;
  /** 옮긴 뒤 저장된 값 */
  moved: Todo;
}

/** 날짜를 옮긴 토스트의 되돌리기. 토스트가 떠 있는 동안 다른 곳에서 다시 고쳤을 수 있어 서버 값을 먼저 보고 덮지 않는다 */
export function useRestoreTodoScheduleMutationOptions() {
  const todoApi = useTodoApi();
  const queryClient = useQueryClient();
  const todoHighlightStore = useTodoHighlightStore();
  const toast = useAppToast();
  const { trackEvent } = useTrack();
  const { timezone } = useDateFormatContext();

  return mutationOptions({
    // 오프라인에 멈춰 두면 한참 뒤 연결되는 순간 날짜가 바뀐다. 바로 실패해 안내한다
    networkMode: 'always',
    mutationKey: TODO_MUTATION_KEYS.listWrites(),
    mutationFn: async ({ before, moved }: RestoreTodoScheduleVariables) => {
      const { todo: current } = unwrap(await todoApi.getTodoDetails(moved.id));
      if (!TodoPolicy.canRestoreSchedule(current, { moved, timezone })) {
        return null;
      }
      return unwrap(
        await todoApi.updateTodoSchedule(moved.id, TodoPolicy.getScheduleValues(before, timezone)),
      );
    },
    onSuccess: (restored) => {
      if (restored == null) {
        toast.toast(t('todo:toast.moveUndoOutdated'));
        return;
      }
      todoHighlightStore.highlight(restored.id);
      trackEvent('todo_undo_completed', { kind: 'reschedule', todo_count: 1 });
    },
    onSettled: (restored, error, { moved }) => {
      if (error != null) {
        return;
      }
      if (restored == null) {
        // 다른 곳에서 고친 값을 몰라 넓게 맞춘다
        invalidateTodos(queryClient);
        return;
      }
      settleTodoEdit(queryClient, { before: moved, after: restored });
    },
    meta: { errorFeedback: { feature: 'todo', fallbackKey: 'todo:toast.scheduleRestoreFailed' } },
  });
}

interface RestoreTodoCategoryVariables {
  /** 옮기기 전 값 */
  before: Todo;
  /** 옮긴 뒤 저장된 값 */
  moved: Todo;
}

/** 카테고리를 옮긴 토스트의 되돌리기. 날짜 되돌리기처럼 서버 값을 먼저 보고 그사이 또 옮긴 것은 덮지 않는다 */
export function useRestoreTodoCategoryMutationOptions() {
  const todoApi = useTodoApi();
  const queryClient = useQueryClient();
  const todoHighlightStore = useTodoHighlightStore();
  const toast = useAppToast();

  return mutationOptions({
    // 오프라인에 멈춰 두면 한참 뒤 연결되는 순간 카테고리가 바뀐다. 바로 실패해 안내한다
    networkMode: 'always',
    mutationKey: TODO_MUTATION_KEYS.listWrites(),
    mutationFn: async ({ before, moved }: RestoreTodoCategoryVariables) => {
      const { todo: current } = unwrap(await todoApi.getTodoDetails(moved.id));
      if (!TodoPolicy.canRestoreCategory(current, moved)) {
        return null;
      }
      return unwrap(await todoApi.changeTodoCategory(moved.id, { categoryId: before.category.id }));
    },
    onSuccess: (restored) => {
      if (restored == null) {
        toast.toast(t('todo:toast.categoryUndoOutdated'));
        return;
      }
      todoHighlightStore.highlight(restored.id);
    },
    onSettled: (restored, error, { moved }) => {
      if (error != null) {
        return;
      }
      if (restored == null) {
        // 다른 곳에서 고친 값을 몰라 넓게 맞춘다
        invalidateTodos(queryClient);
        return;
      }
      settleTodoEdit(queryClient, { before: moved, after: restored });
    },
    meta: { errorFeedback: { feature: 'todo', fallbackKey: 'todo:toast.categoryRestoreFailed' } },
  });
}

interface CreateTodoVariables {
  values: TodoComposerFormValues;
  /** 함께 만들 하위 할 일 제목 */
  subTodoTitles: readonly string[];
  composition: TodoComposition;
}

export function useCreateTodoMutationOptions() {
  const haptics = useHaptics();
  const todoApi = useTodoApi();
  const { trackEvent, trackAttributedFeatureSuccess } = useTrack();
  const queryClient = useQueryClient();
  const toast = useAppToast();

  return mutationOptions({
    // 연결이 없을 때 요청을 쥐고 기다리면 저장 시트가 스피너만 돈다. 바로 실패해 입력값을 지킨다
    networkMode: 'always',
    mutationKey: TODO_MUTATION_KEYS.completionWrites(),
    mutationFn: async ({ values, subTodoTitles }: CreateTodoVariables) => {
      const result = await todoApi.createTodo(values, subTodoTitles);
      return unwrap(result);
    },
    onMutate: async ({ values, subTodoTitles }) => {
      const startDate = values.startDate;
      const span = TodoSchedulePolicy.getDateSpan(values);
      const ticket = await beginTodoWrite(queryClient, {
        date: startDate,
        isCompletionAffected: true,
      });

      const category = TodoCategoryPolicy.findCategory(
        getCachedTodoCategories(queryClient)?.categories ?? [],
        values.categoryId,
      );

      // 카테고리를 찾지 못하면 낙관적 삽입을 건너뛰고 서버 응답 뒤 invalidate로 맞춘다
      if (category == null) {
        return { startDate, span, ticket, optimisticId: undefined };
      }

      const optimisticTodo: OptimisticTodo = {
        id: createOptimisticId(),
        title: values.title,
        startDate: values.startDate,
        endDate: values.endDate,
        occurrenceDate: null,
        category: pick(category, ['id', 'name', 'color', 'icon']),
        completed: false,
        localTime: TodoSchedulePolicy.findScheduledTime(values),
        scheduledAt: null,
        isAllDay: values.isAllDay,
        priority: values.priority,
        reminderMinutes: values.reminderMinutes,
        visibility: values.visibility,
        recurrenceGroupId: null,
        repeat: null,
        subTodos: subTodoTitles.map((title) => ({
          id: createOptimisticId(),
          title,
          completed: false,
        })),
        commentCount: 0,
        optimistic: true,
      };

      appendTodoToList(queryClient, { date: startDate }, optimisticTodo);
      syncDailyCompletionWithList(queryClient, { date: startDate });

      return { startDate, span, ticket, optimisticId: optimisticTodo.id };
    },
    onSuccess: (saved, { values, composition }, { startDate, optimisticId }) => {
      // 응답이 만든 할 일 전체라 목록·존재 여부·카테고리 개수를 응답으로 고치고 다시 받지 않는다
      if (optimisticId != null) {
        saveCreatedTodo(queryClient, { date: startDate, optimisticId }, saved);
        changeCachedCategoryTodoCount(queryClient, { categoryId: saved.category.id, delta: 1 });
      }
      setTodoOverviewInCache(queryClient, (overview) =>
        TodoOverviewPolicy.withTodoCreated(overview),
      );
      emitTodoCreated();
      trackEvent('todo_created', toTodoCreatedMetrics(values, composition));
      const accountId = getCachedMe(queryClient)?.id;
      if (accountId != null) {
        trackAttributedFeatureSuccess({ accountId, feature: 'todo_creation' });
      }
    },
    onError: (error, _variables, context) => {
      if (context?.optimisticId != null) {
        removeTodoFromList(queryClient, { date: context.startDate, todoId: context.optimisticId });
        syncDailyCompletionWithList(queryClient, { date: context.startDate });
      }

      if (isCategoryTodoLimitError(error)) {
        haptics.notify('error');
        toast.error(t('todo:toast.categoryLimitReached'));
      }
    },
    onSettled: (_saved, error, { values }, context) => {
      // 카테고리를 몰라 낙관적으로 넣지 못했으면 개수도 서버에 묻는다
      if (error == null && context?.optimisticId == null) {
        invalidateTodoCategories(queryClient);
      }
      settleTodoWrite(queryClient, {
        date: values.startDate,
        span: context?.span ?? createTodoDateSpan(values.startDate, null),
        isCompletionAffected: true,
        hasFailed: error != null || context?.optimisticId == null,
        ticket: context?.ticket,
      });
    },
    meta: {
      errorFeedback: {
        feature: 'todo',
        fallbackKey: 'todo:toast.saveFailed',
        describe: () => t('todo:toast.inputKept'),
        isHandledByFeature: isCategoryTodoLimitError,
      },
    },
  });
}

interface UpdateTodoVariables {
  todoId: number;
  fields: TodoFieldChanges;
  options?: TodoSeriesEditOptions;
}

export function useUpdateTodoMutationOptions() {
  const todoApi = useTodoApi();
  const { trackEvent } = useTrack();
  const queryClient = useQueryClient();
  const showTodoSeriesFailure = useTodoSeriesFailureFeedback();
  const toast = useAppToast();

  return mutationOptions({
    // 연결이 없을 때 요청을 쥐고 기다리면 저장 시트가 스피너만 돈다. 바로 실패해 입력값을 지킨다
    networkMode: 'always',
    // 저장을 기다리는 시트라 낙관적으로 쓰지 않는다. 다른 체크의 낙관적 값을 재조회로 덮지 않게 같은 키로 센다
    mutationKey: TODO_MUTATION_KEYS.listWrites(),
    mutationFn: async ({ todoId, fields, options }: UpdateTodoVariables) => {
      const result = await todoApi.updateTodo(todoId, fields, options);
      return unwrap(result);
    },
    onMutate: ({ todoId }) => ({ before: findCachedTodo(queryClient, { todoId }) }),
    onSuccess: (saved, variables) => {
      const isFollowingRepeatChanged =
        variables.options?.repeat != null && variables.options.scope === 'THIS_AND_FOLLOWING';
      toast.success(
        t(isFollowingRepeatChanged ? 'todo:toast.followingUpdated' : 'todo:toast.todoUpdated'),
      );
      trackEvent('todo_edited', {
        todo_id: variables.todoId,
        field: toTodoEditedFields(variables.fields, variables.options),
        ...(('priority' in variables.fields || 'reminderMinutes' in variables.fields) &&
          toTodoPreferenceMetrics(saved)),
      });
      if (variables.options?.scope != null) {
        trackEvent('todo_series_edited', { scope: variables.options.scope });
      }
      // oxlint-disable-next-line aido/no-strict-nullish -- repeat null만 반복 끝내기다
      if (variables.options?.repeat === null) {
        trackEvent('todo_series_stopped');
      }
    },
    onError: (error) => {
      showTodoSeriesFailure(error);
    },
    onSettled: (saved, _error, { options }, context) => {
      if (saved == null) {
        return;
      }
      // 반복 범위·규칙을 바꾸면 바뀐 회차의 날짜를 몰라 넓게 맞춘다.
      // oxlint-disable-next-line aido/no-strict-nullish -- repeat null은 반복 끝내기다
      if (options?.scope == null && options?.repeat === undefined) {
        settleTodoEdit(queryClient, { before: context?.before ?? null, after: saved });
      } else {
        settleTodoSeriesWrite(queryClient);
      }
    },
    meta: {
      errorFeedback: {
        feature: 'todo',
        fallbackKey: 'todo:toast.todoUpdateFailed',
        isHandledByFeature: isTodoSeriesFailure,
      },
    },
  });
}
