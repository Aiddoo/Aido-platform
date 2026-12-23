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

import { isReminderTurnedOff } from '../domains/todo-reminder.model';
import { type TodoSchedule, TodoSchedulePolicy } from '../domains/todo-schedule.model';
import { getToggledVisibility, isPrivateVisibility } from '../domains/todo-visibility.model';
import { useOpenTodoRepeatPicker } from '../hooks/use-open-todo-repeat-picker';
import type { TodoComposerFormValues, TodoFormValues } from '../schemas/todo-form.schema';
import { formatTodoPeriod } from '../utils/todo-period.view-model';
import { TODO_PRIORITY_STYLE } from '../utils/todo-priority.view-model';
import { formatRepeatSummary } from '../utils/todo-repeat-summary.view-model';
import { TodoDatePicker } from './todo-date-picker';
import { type TodoMoreChange, TodoMoreOptions } from './todo-more-options';
import { TodoPriorityPicker } from './todo-priority-picker';
import { TodoTimePicker, type TodoTimeValue } from './todo-time-picker';

export type TodoScheduleChipsValue = TodoSchedule &
  Pick<TodoFormValues, 'visibility' | 'categoryId' | 'priority' | 'reminderMinutes'>;

/** 칩 조각이 함께 받는 값. 칩은 자기 칸만 바꾼 값 전체를 돌려준다 */
interface ScheduleChipFieldProps<TValue extends TodoScheduleChipsValue> {
  value: TValue;
  onChange: (value: TValue) => void;
  /** 고르기 시트가 닫히기 시작할 때. 작성 시트는 여기서 제목 칸으로 키보드를 돌린다 */
  onPickerCloseStart?: () => void;
}

export interface TodoScheduleChipsProps<
  TValue extends TodoScheduleChipsValue,
> extends ScheduleChipFieldProps<TValue> {
  /** 반복의 한 회차를 고친다. 날짜를 옮겨도 그 회차에만 적용돼 반복 규칙은 그대로 둔다 */
  isSeriesOccurrence?: boolean;
  /** 반복 규칙을 바꿀 수 없는 할 일은 반복 칩을 숨긴다 */
  canChangeRepeat?: boolean;
}

/** 고르지 않은 칸까지 모두 보이는 칩 줄. 줄을 다르게 짜는 창은 아래 조각으로 자기 줄을 조립한다 */
export function TodoScheduleChips<TValue extends TodoScheduleChipsValue>({
  isSeriesOccurrence,
  canChangeRepeat = true,
  ...field
}: TodoScheduleChipsProps<TValue>) {
  return (
    <SheetChipRow>
      <TodoScheduleChips.Date {...field} isSeriesOccurrence={isSeriesOccurrence} />
      <TodoScheduleChips.Time {...field} />
      <TodoScheduleChips.Priority {...field} />
      {canChangeRepeat && <TodoScheduleChips.Repeat {...field} />}
      <TodoScheduleChips.Visibility {...field} />
      <TodoScheduleChips.Category {...field} />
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

interface DateProps<TValue extends TodoScheduleChipsValue> extends ScheduleChipFieldProps<TValue> {
  isSeriesOccurrence?: boolean;
}

TodoScheduleChips.Date = function Date<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
  isSeriesOccurrence = false,
}: DateProps<TValue>) {
  const openSheet = useOpenSheet();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();

  const handlePress = async () => {
    const startDate = await openSheet<DateKey>(
      (close) => (
        <TodoDatePicker value={value.startDate} onChange={close} onCancel={() => close()} />
      ),
      { onCloseStart: onPickerCloseStart, hasFixedHeader: true },
    );
    if (startDate != null) {
      onChange({
        ...value,
        ...TodoSchedulePolicy.withStartDate(value, startDate, { isSeriesOccurrence }),
      });
    }
  };

  return (
    <TodoScheduleChips.DateLabel
      label={formatTodoPeriod(value, todayKey, dateFormatContext)}
      onPress={handlePress}
    />
  );
};

/** 시간 칩. 시간을 정하면 옆에 알림 칩이 함께 보인다 */
TodoScheduleChips.Time = function Time<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
}: ScheduleChipFieldProps<TValue>) {
  const { t } = useTranslation('todo');
  const openSheet = useOpenSheet();
  const dateFormatContext = useDateFormatContext();
  // 루트 overlay라 경계로 터지지 않게 Suspense 대신 상태로 읽는다. 읽지 못하면 설정 기본 표기다
  const { data: preference, isFetched } = useQuery(useGetPreferenceQueryOptions());
  const displayedTime = TodoSchedulePolicy.findScheduledTime(value);
  const reminderCount = (value.reminderMinutes ?? DEFAULT_TODO_REMINDER_MINUTES).length;
  const remindersOff = isReminderTurnedOff(value.reminderMinutes);
  const timeLabel =
    displayedTime == null
      ? t('chip.allDay')
      : formatHHmmTime(displayedTime, selectTimeFormat(preference), dateFormatContext);

  // 설정을 읽는 동안 다른 표기로 먼저 보였다가 바뀌지 않게 카테고리 칩과 같은 자리 잡기를 보인다
  if (displayedTime != null && preference == null && !isFetched) {
    return <ActionButton.Loading />;
  }

  const openPicker = async (initialView: 'time' | 'reminders') => {
    const time = await openSheet<TodoTimeValue>(
      (close) => (
        <QueryErrorBoundary fallback={TodoTimePicker.Error}>
          <Suspense fallback={<TodoTimePicker.Loading />}>
            <TodoTimePicker
              initialView={initialView}
              isRecurring={value.repeat != null}
              value={{ ...value, reminderMinutes: value.reminderMinutes ?? null }}
              onChange={close}
              onCancel={() => close()}
            />
          </Suspense>
        </QueryErrorBoundary>
      ),
      { onCloseStart: onPickerCloseStart, hasFixedHeader: true },
    );
    if (time != null) {
      onChange({ ...value, ...time });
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
};

TodoScheduleChips.Priority = function Priority<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
}: ScheduleChipFieldProps<TValue>) {
  const { t } = useTranslation('todo');
  const openSheet = useOpenSheet();
  const priority = value.priority ?? 'NONE';
  const style = TODO_PRIORITY_STYLE[priority];

  const handlePress = async () => {
    const selected = await openSheet<TodoPriority>(
      (close) => <TodoPriorityPicker value={priority} onChange={close} onCancel={() => close()} />,
      { onCloseStart: onPickerCloseStart, hasFixedHeader: true },
    );
    if (selected != null && selected !== priority) {
      onChange({ ...value, priority: selected });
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
};

TodoScheduleChips.Repeat = function Repeat<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
}: ScheduleChipFieldProps<TValue>) {
  const { t } = useTranslation('todo');
  const openRepeatPicker = useOpenTodoRepeatPicker();
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();

  const handlePress = async () => {
    const next = await openRepeatPicker(value, { onCloseStart: onPickerCloseStart });
    if (next != null) {
      onChange({ ...value, ...TodoSchedulePolicy.withRepeat(value, next) });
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
};

TodoScheduleChips.Visibility = function Visibility<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
}: Pick<ScheduleChipFieldProps<TValue>, 'value' | 'onChange'>) {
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
      onPress={() => onChange({ ...value, visibility: getToggledVisibility(value.visibility) })}
    />
  );
};

/** 루트 overlay에 그려지므로 칩 조회 실패가 앱 경계까지 올라가지 않게 칩만 숨긴다 */
TodoScheduleChips.Category = function Category<TValue extends TodoScheduleChipsValue>(
  props: ScheduleChipFieldProps<TValue>,
) {
  return (
    <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
      <Suspense fallback={<ActionButton.Loading />}>
        <CategoryChip {...props} />
      </Suspense>
    </QueryErrorBoundary>
  );
};

interface MoreProps extends ScheduleChipFieldProps<TodoComposerFormValues> {
  onSubTodosPress: () => void;
}

/** 줄에서 뺀 시간·반복·우선순위·하위 할 일을 고르는 "더 보기" */
TodoScheduleChips.More = function More({
  value,
  onChange,
  onPickerCloseStart,
  onSubTodosPress,
}: MoreProps) {
  const { t } = useTranslation('todo');
  const openSheet = useOpenSheet();

  const handlePress = async () => {
    const change = await openSheet<TodoMoreChange>(
      (close) => <TodoMoreOptions value={value} onChange={close} />,
      { onCloseStart: onPickerCloseStart, hasFixedHeader: true },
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
      .with({ type: 'subTodos' }, () => onSubTodosPress())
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
};

function CategoryChip<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
}: ScheduleChipFieldProps<TValue>) {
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
      { onCloseStart: onPickerCloseStart },
    );
    if (categoryId != null) {
      onChange({ ...value, categoryId });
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
