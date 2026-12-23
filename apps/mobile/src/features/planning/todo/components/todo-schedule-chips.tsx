import { DEFAULT_TODO_REMINDER_MINUTES, type TodoPriority } from '@aido/api/vocabulary';
import {
  selectTimeFormat,
  useGetPreferenceQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import { CategoryPickForm } from '@src/features/planning/category/components/category-pick-form';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import type { DateKey } from '@src/shared/date/date-key';
import { formatHHmmTime } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  ActionButton,
  Box,
  FlagFilledIcon,
  FlagIcon,
  CalendarIcon,
  ClockIcon,
  BellIcon,
  BellOffIcon,
  FriendsIcon,
  LockIcon,
  MoreIcon,
  type OpenSheetOptions,
  QueryErrorBoundary,
  QueryErrorFallback,
  RepeatIcon,
  SheetChipRow,
  useOpenSheet,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { type ComponentProps, Suspense } from 'react';
import { match } from 'ts-pattern';

import { type TodoSchedule, TodoSchedulePolicy } from '../domains/todo-schedule.model';
import { getToggledVisibility, isPrivateVisibility } from '../domains/todo-visibility.model';
import { useOpenTodoMoreOptions } from '../hooks/use-open-todo-more-options';
import { useOpenTodoPriorityPicker } from '../hooks/use-open-todo-priority-picker';
import { useOpenTodoRepeatPicker } from '../hooks/use-open-todo-repeat-picker';
import { useOpenTodoTimePicker } from '../hooks/use-open-todo-time-picker';
import type { TodoFormValues } from '../schemas/todo-form.schema';
import { formatTodoPeriod } from '../utils/todo-period.view-model';
import { TODO_PRIORITY_STYLE } from '../utils/todo-priority.view-model';
import { formatRepeatSummary } from '../utils/todo-repeat-summary.view-model';
import { TodoDatePicker } from './todo-date-picker';
import type { TodoTimeValue } from './todo-time-picker';

export type TodoScheduleChipsValue = TodoSchedule &
  Pick<TodoFormValues, 'visibility' | 'categoryId' | 'priority' | 'reminderMinutes'>;

interface ChipProps<T> {
  value: TodoScheduleChipsValue;
  onChange: (next: T) => void;
  sheetOptions: OpenSheetOptions;
}

interface TodoScheduleChipsProps {
  value: TodoScheduleChipsValue;
  onChange: (value: TodoScheduleChipsValue) => void;
  /** 반복의 한 회차를 고친다. 날짜를 옮겨도 그 회차에만 적용돼 반복 규칙은 그대로 둔다 */
  isSeriesOccurrence?: boolean;
  /** 반복 규칙을 바꿀 수 없는 할 일은 반복 칩을 숨긴다 */
  canChangeRepeat?: boolean;
  /** 고르기 시트가 닫히기 시작할 때. 작성 시트는 여기서 제목 칸으로 키보드를 돌린다 */
  onPickerCloseStart?: () => void;
  /** 고르지 않은 시간·반복·우선순위 칩을 숨기고 줄 끝의 "더 보기"에서 고른다. 만들기 창이 칩 줄을 짧게 둔다 */
  isUnsetHidden?: boolean;
  /** "더 보기"에서 하위 할 일을 골랐다. 넘기는 곳(만들기 창)만 그 줄이 보인다 */
  onSubTodosPress?: () => void;
}

export function TodoScheduleChips({
  value,
  onChange,
  isSeriesOccurrence = false,
  canChangeRepeat = true,
  onPickerCloseStart,
  isUnsetHidden = false,
  onSubTodosPress,
}: TodoScheduleChipsProps) {
  const sheetOptions = { onCloseStart: onPickerCloseStart };

  return (
    <SheetChipRow>
      <DateChip
        value={value}
        onChange={(startDate) =>
          onChange({
            ...value,
            ...TodoSchedulePolicy.withStartDate(value, startDate, { isSeriesOccurrence }),
          })
        }
        sheetOptions={sheetOptions}
      />
      <TimeAndReminderChips
        value={value}
        onChange={(time) => onChange({ ...value, ...time })}
        sheetOptions={sheetOptions}
        isUnsetHidden={isUnsetHidden}
      />
      {!(isUnsetHidden && (value.priority ?? 'NONE') === 'NONE') && (
        <TodoPriorityChip
          priority={value.priority ?? 'NONE'}
          onChange={(priority) => onChange({ ...value, priority })}
          sheetOptions={sheetOptions}
        />
      )}
      {canChangeRepeat && !(isUnsetHidden && value.repeat == null) && (
        <RepeatChip
          value={value}
          onChange={(repeat) =>
            onChange({ ...value, ...TodoSchedulePolicy.withRepeat(value, repeat) })
          }
          sheetOptions={sheetOptions}
        />
      )}
      <VisibilityChip
        value={value}
        onChange={() => onChange({ ...value, visibility: getToggledVisibility(value.visibility) })}
      />
      {/* 루트 overlay에 그려지므로 칩 조회 실패가 앱 경계까지 올라가지 않게 칩만 숨긴다 */}
      <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
        <Suspense fallback={<ActionButton.Loading />}>
          <CategoryChip
            value={value}
            onChange={(categoryId) => onChange({ ...value, categoryId })}
            sheetOptions={sheetOptions}
          />
        </Suspense>
      </QueryErrorBoundary>
      {isUnsetHidden && (
        <MoreOptionsChip
          value={value}
          onChange={onChange}
          sheetOptions={sheetOptions}
          canChangeRepeat={canChangeRepeat}
          onSubTodosPress={onSubTodosPress}
        />
      )}
    </SheetChipRow>
  );
}

type ScheduleChipProps = Omit<ComponentProps<typeof ActionButton>, 'icon' | 'isActive'>;

/** 날짜 칩의 모양. 값만 받아 새 기능 소개의 예시 장면도 같은 칩을 그린다 */
TodoScheduleChips.DateLabel = function DateLabel(props: ScheduleChipProps) {
  return (
    <ActionButton
      icon={<ActionButton.Icon Icon={CalendarIcon} colorClassName="text-main" />}
      isActive
      {...props}
    />
  );
};

interface TimeLabelProps extends ScheduleChipProps {
  /** 시간을 정하지 않은 종일이면 옅게 그린다 */
  isSet: boolean;
}

TodoScheduleChips.TimeLabel = function TimeLabel({ isSet, ...props }: TimeLabelProps) {
  return (
    <ActionButton
      icon={
        <ActionButton.Icon
          Icon={ClockIcon}
          colorClassName={cn(!isSet && 'text-gray-5', isSet && 'text-main')}
        />
      }
      isActive={isSet}
      {...props}
    />
  );
};

function DateChip({ value, onChange, sheetOptions }: ChipProps<DateKey>) {
  const openSheet = useOpenSheet();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();

  const handlePress = async () => {
    const startDate = await openSheet<DateKey>(
      (close) => (
        <TodoDatePicker value={value.startDate} onChange={close} onCancel={() => close()} />
      ),
      { ...sheetOptions, hasFixedHeader: true },
    );
    if (startDate != null) {
      onChange(startDate);
    }
  };

  return (
    <TodoScheduleChips.DateLabel
      label={formatTodoPeriod(value, todayKey, dateFormatContext)}
      onPress={handlePress}
    />
  );
}

function TimeAndReminderChips({
  value,
  onChange,
  sheetOptions,
  isUnsetHidden,
}: ChipProps<TodoTimeValue> & { isUnsetHidden: boolean }) {
  const { t } = useTranslation('todo');
  const openTimePicker = useOpenTodoTimePicker();
  const dateFormatContext = useDateFormatContext();
  // 루트 overlay라 경계로 터지지 않게 Suspense 대신 상태로 읽는다. 읽지 못하면 설정 기본 표기다
  const { data: preference, isError } = useQuery(useGetPreferenceQueryOptions());
  const displayedTime = TodoSchedulePolicy.findScheduledTime(value);
  const reminderCount = (value.reminderMinutes ?? DEFAULT_TODO_REMINDER_MINUTES).length;
  const remindersOff = reminderCount === 0;
  const timeLabel =
    displayedTime == null
      ? t('chip.allDay')
      : formatHHmmTime(displayedTime, selectTimeFormat(preference), dateFormatContext);

  // 설정을 읽는 동안 다른 표기로 먼저 보였다가 바뀌지 않게 카테고리 칩과 같은 자리 잡기를 보인다
  if (displayedTime != null && preference == null && !isError) {
    return <ActionButton.Loading />;
  }
  if (displayedTime == null && isUnsetHidden) {
    return null;
  }

  const openPicker = async (initialView: 'time' | 'reminders') => {
    const time = await openTimePicker(value, { ...sheetOptions, initialView });
    if (time != null) {
      onChange(time);
    }
  };

  return (
    <>
      <TodoScheduleChips.TimeLabel
        label={timeLabel}
        isSet={displayedTime != null}
        onPress={() => openPicker('time')}
      />
      {displayedTime != null && (
        <ActionButton
          icon={
            <ActionButton.Icon
              Icon={remindersOff ? BellOffIcon : BellIcon}
              colorClassName="text-gray-6"
            />
          }
          label={remindersOff ? t('reminders.off') : t('reminders.count', { count: reminderCount })}
          onPress={() => openPicker('reminders')}
        />
      )}
    </>
  );
}

function RepeatChip({
  value,
  onChange,
  sheetOptions,
}: ChipProps<Pick<TodoSchedule, 'startDate' | 'repeat'>>) {
  const { t } = useTranslation('todo');
  const openRepeatPicker = useOpenTodoRepeatPicker();
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();

  const handlePress = async () => {
    const next = await openRepeatPicker(value, sheetOptions);
    if (next != null) {
      onChange(next);
    }
  };

  return (
    <ActionButton
      icon={
        <ActionButton.Icon
          Icon={RepeatIcon}
          colorClassName={cn(
            value.repeat == null && 'text-gray-5',
            value.repeat != null && 'text-main',
          )}
        />
      }
      label={
        value.repeat == null
          ? t('chip.repeat')
          : formatRepeatSummary(value.repeat, todayKey, dateFormatContext)
      }
      isActive={value.repeat != null}
      onPress={handlePress}
    />
  );
}

function VisibilityChip({ value, onChange }: Omit<ChipProps<void>, 'sheetOptions'>) {
  const { t } = useTranslation('todo');
  const isPrivate = isPrivateVisibility(value.visibility);

  return (
    <ActionButton
      icon={
        isPrivate ? (
          <ActionButton.Icon Icon={LockIcon} colorClassName="text-gray-6" />
        ) : (
          <ActionButton.Icon Icon={FriendsIcon} colorClassName="text-gray-5" />
        )
      }
      label={isPrivate ? t('chip.private') : t('chip.public')}
      onPress={() => onChange()}
    />
  );
}

function CategoryChip({ value, onChange, sheetOptions }: ChipProps<number>) {
  const { t } = useTranslation('todo');
  const openSheet = useOpenSheet();
  const {
    data: { categories },
  } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const category = TodoCategoryPolicy.findCategory(categories, value.categoryId);

  const handlePress = async () => {
    const categoryId = await openSheet<number>(
      (close) => (
        <QueryErrorBoundary fallback={CategoryPickForm.Error}>
          <Suspense fallback={<CategoryPickForm.Loading />}>
            <CategoryPickForm
              defaultValue={value.categoryId}
              onSubmit={close}
              submitLabel={t('add.submit')}
            />
          </Suspense>
        </QueryErrorBoundary>
      ),
      sheetOptions,
    );
    if (categoryId != null) {
      onChange(categoryId);
    }
  };

  return (
    <ActionButton
      icon={
        <Box
          className={cn('size-2 rounded-full', category == null && 'bg-gray-5')}
          style={category == null ? undefined : { backgroundColor: category.color }}
        />
      }
      label={category?.name ?? t('chip.category')}
      onPress={handlePress}
    />
  );
}

interface TodoPriorityChipProps {
  priority: TodoPriority;
  onChange: (priority: TodoPriority) => void;
  sheetOptions: OpenSheetOptions;
}

function TodoPriorityChip({ priority, onChange, sheetOptions }: TodoPriorityChipProps) {
  const { t } = useTranslation('todo');
  const openPriorityPicker = useOpenTodoPriorityPicker();
  const style = TODO_PRIORITY_STYLE[priority];
  const handlePress = async () => {
    const selected = await openPriorityPicker(priority, sheetOptions);
    if (selected != null && selected !== priority) {
      onChange(selected);
    }
  };
  return (
    <ActionButton
      icon={
        <ActionButton.Icon
          Icon={priority === 'NONE' ? FlagIcon : FlagFilledIcon}
          colorClassName={style.foreground}
        />
      }
      label={priority === 'NONE' ? t('priority.title') : style.code}
      accessibilityLabel={t('priority.accessibility', { value: t(`priority.${priority}`) })}
      onPress={handlePress}
    />
  );
}

interface MoreOptionsChipProps extends ChipProps<TodoScheduleChipsValue> {
  canChangeRepeat: boolean;
  onSubTodosPress: (() => void) | undefined;
}

function MoreOptionsChip({
  value,
  onChange,
  sheetOptions,
  canChangeRepeat,
  onSubTodosPress,
}: MoreOptionsChipProps) {
  const { t } = useTranslation('todo');
  const openMoreOptions = useOpenTodoMoreOptions();

  const handlePress = async () => {
    const change = await openMoreOptions(
      { value, canChangeRepeat, hasSubTodos: onSubTodosPress != null },
      sheetOptions,
    );
    if (change == null) {
      return;
    }
    match(change)
      .with({ type: 'time' }, ({ time }) => onChange({ ...value, ...time }))
      .with({ type: 'repeat' }, ({ repeat }) =>
        onChange({ ...value, ...TodoSchedulePolicy.withRepeat(value, repeat) }),
      )
      .with({ type: 'priority' }, ({ priority }) => onChange({ ...value, priority }))
      .with({ type: 'subTodos' }, () => onSubTodosPress?.())
      .exhaustive();
  };

  return (
    <ActionButton
      icon={<ActionButton.Icon Icon={MoreIcon} colorClassName="text-gray-5" />}
      label={t('chip.more')}
      accessibilityLabel={t('add.moreOptions')}
      onPress={handlePress}
      testID="todo-chip-more"
    />
  );
}
