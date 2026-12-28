import {
  selectTimeFormat,
  useGetTimeFormatQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { addDaysToDateKey } from '@src/shared/date/date-key';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  RouteBottomSheet,
  CalendarIcon,
  ShapesIcon,
  ClockIcon,
  DuplicateIcon,
  EditIcon,
  HStack,
  RepeatIcon,
  SettingsListGroup,
  type SheetRouteExit,
  Text,
  TextSkeleton,
  TodayIcon,
  TomorrowIcon,
  TrashIcon,
  useConfirmBottomSheet,
  VStack,
} from '@src/shared/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Skeleton } from 'heroui-native';
import type { ComponentProps, PropsWithChildren } from 'react';

import { TodoPolicy } from '../domains/todo.model';
import { useDeleteTodo } from '../hooks/use-delete-todo';
import { useIsPushOff } from '../hooks/use-is-push-off';
import { useMoveTodoMutationOptions } from '../hooks/use-move-todo-mutation-options';
import { useSelectTodoScope } from '../hooks/use-select-todo-scope';
import { useSuspenseSheetTodo } from '../hooks/use-suspense-sheet-todo';
import { useTodoSheetDateKey } from '../hooks/use-todo-params';
import { useStopTodoSeriesMutationOptions } from '../queries/todo-series.mutations';
import { formatTodoPeriod } from '../utils/todo-period.view-model';
import { formatRepeatRuleLabel } from '../utils/todo-repeat-summary.view-model';
import { getScheduleSpokenLabel } from '../utils/todo-row.view-model';
import { formatTodoTime } from '../utils/todo-time.view-model';
import { TodoScopeStep } from './todo-scope-step';

const LOADING_ROW_COUNT = 7;

type TodoActionsBottomSheetProps = Omit<
  ComponentProps<typeof RouteBottomSheet>,
  'fallbackHref' | 'loading'
>;

/** 할 일 하나의 ⋯ 메뉴. 자식(받은 감사 등)은 할 일 제목과 메뉴 사이에 놓인다 */
export function TodoActionsBottomSheet({ children, ...props }: TodoActionsBottomSheetProps) {
  return (
    <RouteBottomSheet {...props} fallbackHref="/feed" loading={<TodoActionsBottomSheet.Loading />}>
      {(sheet) => (
        <TodoActionsBottomSheet.ActionList onClose={sheet.close}>
          {children(sheet)}
        </TodoActionsBottomSheet.ActionList>
      )}
    </RouteBottomSheet>
  );
}

interface TodoActionListProps extends PropsWithChildren {
  onClose: (next?: SheetRouteExit) => void;
}

function TodoActionsBottomSheetActionList({ onClose, children }: TodoActionListProps) {
  const { t, i18n } = useTranslation(['todo', 'common']);
  const { fontScale } = useFontScale();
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
  const isPushOff = useIsPushOff();
  // 시간 표기만 정하는 값이라 기다리지 않는다. 받기 전에는 기본 표기로 보인다
  const { data: timeFormat = selectTimeFormat(undefined) } = useQuery(
    useGetTimeFormatQueryOptions(),
  );

  if (todo == null) {
    return null;
  }

  // 저장 중에는 같은 요청이 두 번 가거나 저장 중에 지우거나 고치러 들어가지 않게 모든 행을 잠근다
  const isBusy = moveTodo.isPending || stopTodoSeries.isPending;
  const isTodoToday = TodoPolicy.isTodoStartingOn(todo, todayKey);

  const toggledStartDate = isTodoToday ? addDaysToDateKey(todayKey, 1) : todayKey;

  const sheetParams = { todoId: todo.id, date };
  const timeLabel = getScheduleSpokenLabel({
    repeat: null,
    isRepeating: false,
    timeLabel: formatTodoTime(todo, timeFormat, dateFormatContext),
    isReminderSilent: TodoPolicy.isReminderSilent(todo, isPushOff),
    language: i18n.language,
  });

  // 아주 큰 글자에서는 값이 이름을 밀지 않게 이름 아래로 내린다
  const getValueProps = (value: string) =>
    fontScale === 'xlarge'
      ? { description: value === '' ? undefined : value }
      : { value: <SettingsListGroup.Value numberOfLines={1}>{value}</SettingsListGroup.Value> };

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
      deleteTodo({ kind: 'todo', todo });
      onClose();

      return;
    }

    const scope = await selectDeleteScope(todo.startDate, TodoPolicy.getDeleteScopes(todo));
    if (scope == null) {
      return;
    }
    deleteTodo({ kind: 'todo', todo, scope });
    onClose();
  };

  const handleStopRepeat = () =>
    stopTodoSeries.mutate({ todoId: todo.id }, { onSuccess: () => onClose() });

  return (
    <TodoScopeStep request={scopeSelector.scopeRequest} onChange={scopeSelector.settleScope}>
      <VStack gap={12}>
        <HStack gap={12} align="center">
          <CategoryIcon
            icon={TodoCategoryPolicy.getIcon(todo.category)}
            color={todo.category.color}
          />
          <Text size="b1" weight="bold" numberOfLines={2} className="flex-1">
            {todo.title}
          </Text>
        </HStack>

        {children}

        <SettingsListGroup className="-mx-4 bg-transparent py-0">
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={EditIcon} />}
            label={t('actions.edit')}
            isDisabled={isBusy}
            onPress={() =>
              onClose({
                type: 'replace',
                href: { pathname: '/todo/[todoId]/edit', params: sheetParams },
              })
            }
          />
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={CalendarIcon} />}
            label={t('actions.changeDate')}
            {...getValueProps(formatTodoPeriod(todo, todayKey, dateFormatContext))}
            isDisabled={isBusy}
            onPress={() =>
              onClose({
                type: 'replace',
                href: { pathname: '/todo/[todoId]/date', params: sheetParams },
              })
            }
          />
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={ClockIcon} />}
            label={t('actions.changeTime')}
            {...getValueProps(timeLabel)}
            isDisabled={isBusy}
            onPress={() =>
              onClose({
                type: 'replace',
                href: { pathname: '/todo/[todoId]/time', params: sheetParams },
              })
            }
          />
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={ShapesIcon} />}
            label={t('actions.changeCategory')}
            {...getValueProps(todo.category.name)}
            isDisabled={isBusy}
            onPress={() =>
              onClose({
                type: 'replace',
                href: { pathname: '/todo/[todoId]/category', params: sheetParams },
              })
            }
          />
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={isTodoToday ? TomorrowIcon : TodayIcon} />}
            label={isTodoToday ? t('actions.doTomorrow') : t('actions.doToday')}
            hasArrow={false}
            isDisabled={isBusy}
            onPress={handleScheduleToggle}
          />
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={DuplicateIcon} />}
            label={t('actions.duplicate')}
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
            <SettingsListGroup.Item
              icon={<SettingsListGroup.Icon Icon={RepeatIcon} />}
              label={t('actions.stopRepeat')}
              {...getValueProps(formatRepeatRuleLabel(todo.repeat, i18n.language))}
              hasArrow={false}
              isDisabled={isBusy}
              onPress={handleStopRepeat}
            />
          )}
          <SettingsListGroup.Separator />
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={TrashIcon} tone="danger" />}
            label={t('actions.delete')}
            tone="danger"
            hasArrow={false}
            isDisabled={isBusy}
            onPress={handleDelete}
            testID="todo-action-delete"
          />
        </SettingsListGroup>
      </VStack>
    </TodoScopeStep>
  );
}
TodoActionsBottomSheet.ActionList = TodoActionsBottomSheetActionList;

function TodoActionsBottomSheetLoading() {
  return (
    <VStack gap={12}>
      <HStack gap={12} align="center">
        <Skeleton className="size-7 rounded-full" />
        <TextSkeleton size="b1" className="w-40" />
      </HStack>
      <VStack className="-mx-4">
        {range(LOADING_ROW_COUNT).map((index) => (
          <SettingsListGroup.Item.Loading
            key={index}
            icon={<Skeleton className="size-6 rounded-full" />}
          />
        ))}
      </VStack>
    </VStack>
  );
}
TodoActionsBottomSheet.Loading = TodoActionsBottomSheetLoading;
