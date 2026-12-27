import { useTodoDeletionSession } from '@src/bootstrap/providers/di-context';
import { addDaysToDateKey } from '@src/shared/date/date-key';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  RouteBottomSheet,
  CalendarDuoIcon,
  CategoryDuoIcon,
  ClockDuoIcon,
  DuplicateDuoIcon,
  EditDuoIcon,
  RepeatDuoIcon,
  type SheetRouteExit,
  TodayDuoIcon,
  TomorrowDuoIcon,
  TrashDuoIcon,
  useActionToastDurationMs,
  useConfirmBottomSheet,
  VStack,
} from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Skeleton } from 'heroui-native';
import type { ComponentProps, ComponentType } from 'react';

import type { TodoDeletionTarget } from '../domains/todo-deletion.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import { useMoveTodoMutationOptions } from '../hooks/use-move-todo-mutation-options';
import { useSelectTodoScope } from '../hooks/use-select-todo-scope';
import { useSuspenseSheetTodo } from '../hooks/use-suspense-sheet-todo';
import { useTodoSheetDateKey } from '../hooks/use-todo-params';
import { useStopTodoSeriesMutationOptions } from '../queries/todo-series.mutations';
import { formatTodoPeriod } from '../utils/todo-period.view-model';
import { TodoActionRow } from './todo-action-row';
import { TodoScopeStep } from './todo-scope-step';

interface TodoActionsBottomSheetProps extends Omit<
  ComponentProps<typeof RouteBottomSheet>,
  'fallbackHref' | 'loading' | 'children'
> {
  /** 목록 맨 위에 붙는 요약 줄(받은 감사 등). 다시 마운트되지 않도록 모듈 수준 컴포넌트를 넘긴다 */
  summary: ComponentType<TodoActionsSummaryProps>;
}

interface TodoActionsSummaryProps {
  todo: Todo;
  onClose: (next?: SheetRouteExit) => void;
}

export function TodoActionsBottomSheet({ summary, ...props }: TodoActionsBottomSheetProps) {
  return (
    <RouteBottomSheet {...props} fallbackHref="/feed" loading={<TodoActionsBottomSheet.Loading />}>
      {(sheet) => <TodoActionsBottomSheet.ActionList summary={summary} onClose={sheet.close} />}
    </RouteBottomSheet>
  );
}

interface TodoActionListProps {
  summary: ComponentType<TodoActionsSummaryProps>;
  onClose: (next?: SheetRouteExit) => void;
}

function TodoActionsBottomSheetActionList({ summary: Summary, onClose }: TodoActionListProps) {
  const { t } = useTranslation(['todo', 'common']);
  const todayKey = useTodayKey();
  const [date] = useTodoSheetDateKey();
  const todo = useSuspenseSheetTodo({ onMissing: onClose });
  const deleteTodo = useDeleteTodo();
  const moveTodo = useMutation(useMoveTodoMutationOptions());
  const stopTodoSeries = useMutation(useStopTodoSeriesMutationOptions());
  const scopeSelector = useSelectTodoScope();
  const { selectDeleteScope } = scopeSelector;
  const confirmBottomSheet = useConfirmBottomSheet();
  const dateFormatContext = useDateFormatContext();

  if (todo == null) {
    return null;
  }

  // 저장 중에는 같은 요청이 두 번 가거나 저장 중에 지우거나 고치러 들어가지 않게 모든 행을 잠근다
  const isBusy = moveTodo.isPending || stopTodoSeries.isPending;
  const isTodoToday = TodoPolicy.isTodoStartingOn(todo, todayKey);

  const toggledStartDate = isTodoToday ? addDaysToDateKey(todayKey, 1) : todayKey;

  const sheetParams = { todoId: todo.id, date };

  const handleScheduleToggle = () =>
    moveTodo.mutate(
      {
        todoId: todo.id,
        input: {
          ...TodoPolicy.getScheduleValues(todo, dateFormatContext.timezone),
          ...TodoPolicy.getDatesMovedTo(todo, toggledStartDate),
        },
      },
      { onSuccess: () => onClose() },
    );

  const confirmMultiDayDelete = () =>
    confirmBottomSheet.openAsync({
      title: t('multiDayDelete.title'),
      description: t('multiDayDelete.description', {
        period: formatTodoPeriod(todo, todayKey, dateFormatContext),
      }),
      cancelLabel: t('common:actions.cancel'),
      confirmLabel: t('multiDayDelete.confirm'),
      confirmVariant: 'danger',
    });

  const handleDelete = async () => {
    if (!TodoPolicy.isRecurringTodo(todo)) {
      if (TodoPolicy.isMultiDayTodo(todo) && !(await confirmMultiDayDelete())) {
        return;
      }
      deleteTodo({ todo });
      onClose();

      return;
    }

    const scope = await selectDeleteScope(todo.startDate, TodoPolicy.getDeleteScopes(todo));
    if (scope == null) {
      return;
    }
    deleteTodo({ todo, scope });
    onClose();
  };

  const handleStopRepeat = () =>
    stopTodoSeries.mutate({ todoId: todo.id }, { onSuccess: () => onClose() });

  return (
    <TodoScopeStep step={scopeSelector}>
      <VStack gap={8}>
        <Summary todo={todo} onClose={onClose} />
        <TodoActionRow
          Icon={EditDuoIcon}
          label={t('actions.edit')}
          hasArrow
          isDisabled={isBusy}
          onPress={() =>
            onClose({
              type: 'replace',
              href: { pathname: '/todo/[todoId]/edit', params: sheetParams },
            })
          }
        />

        <TodoActionRow
          Icon={CalendarDuoIcon}
          label={t('actions.changeDate')}
          hasArrow
          isDisabled={isBusy}
          onPress={() =>
            onClose({
              type: 'replace',
              href: { pathname: '/todo/[todoId]/date', params: sheetParams },
            })
          }
        />

        <TodoActionRow
          Icon={ClockDuoIcon}
          label={t('actions.changeTime')}
          hasArrow
          isDisabled={isBusy}
          onPress={() =>
            onClose({
              type: 'replace',
              href: { pathname: '/todo/[todoId]/time', params: sheetParams },
            })
          }
        />

        <TodoActionRow
          Icon={CategoryDuoIcon}
          label={t('actions.changeCategory')}
          hasArrow
          isDisabled={isBusy}
          onPress={() =>
            onClose({
              type: 'replace',
              href: { pathname: '/todo/[todoId]/category', params: sheetParams },
            })
          }
        />

        <TodoActionRow
          Icon={isTodoToday ? TomorrowDuoIcon : TodayDuoIcon}
          label={isTodoToday ? t('actions.doTomorrow') : t('actions.doToday')}
          isDisabled={isBusy}
          onPress={handleScheduleToggle}
        />

        <TodoActionRow
          Icon={DuplicateDuoIcon}
          label={t('actions.duplicate')}
          hasArrow
          isDisabled={isBusy}
          onPress={() =>
            onClose({
              type: 'replace',
              href: { pathname: '/todo/new', params: { copyTodoId: todo.id, date } },
            })
          }
          testID="todo-action-duplicate"
        />

        {TodoPolicy.hasRepeatRule(todo) && (
          <TodoActionRow
            Icon={RepeatDuoIcon}
            label={t('actions.stopRepeat')}
            isDisabled={isBusy}
            onPress={handleStopRepeat}
          />
        )}

        <TodoActionRow
          Icon={TrashDuoIcon}
          label={t('actions.delete')}
          isDanger
          isDisabled={isBusy}
          onPress={handleDelete}
          testID="todo-action-delete"
        />
      </VStack>
    </TodoScopeStep>
  );
}
TodoActionsBottomSheet.ActionList = TodoActionsBottomSheetActionList;

function TodoActionsBottomSheetLoading() {
  return (
    <VStack gap={8}>
      {range(7).map((index) => (
        <Skeleton key={index} className="h-14 w-full rounded-xl" />
      ))}
    </VStack>
  );
}
TodoActionsBottomSheet.Loading = TodoActionsBottomSheetLoading;

/** 화면에서 바로 빼고 되돌리기 토스트가 떠 있는 동안 기다렸다 보낸다. 결과 안내는 `TodoDeletionFeedback`이 한다 */
function useDeleteTodo() {
  const todoDeletionSession = useTodoDeletionSession();
  const holdMs = useActionToastDurationMs();

  return (target: TodoDeletionTarget) => todoDeletionSession.hold(target, { holdMs });
}
