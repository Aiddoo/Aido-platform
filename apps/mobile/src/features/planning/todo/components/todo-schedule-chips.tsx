import { DEFAULT_TODO_REMINDER_MINUTES, type TodoPriority } from '@aido/api/vocabulary';
import {
  selectTimeFormat,
  useGetPreferenceQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import { CategoryPickForm } from '@src/features/planning/category/components/category-pick-form';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { ANIMATION } from '@src/shared/constants/animation';
import type { DateKey } from '@src/shared/date/date-key';
import { formatHHmmTime } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Button,
  FlagFilledIcon,
  CalendarIcon,
  ClockIcon,
  BellOffIcon,
  FriendsIcon,
  IconButton,
  LockIcon,
  MoreIcon,
  QueryErrorBoundary,
  QueryErrorFallback,
  RepeatIcon,
  type StyledIcon,
  Text,
  useOpenSheet,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Skeleton } from 'heroui-native';
import {
  type ComponentProps,
  type ReactNode,
  Suspense,
  useEffect,
  useEffectEvent,
  useRef,
} from 'react';
import Animated, { FadeIn, LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated';

import type { TitleSchedule } from '../domains/title-schedule.model';
import { isReminderTurnedOff } from '../domains/todo-reminder.model';
import {
  type TodoRepeatChoice,
  type TodoSchedule,
  TodoSchedulePolicy,
} from '../domains/todo-schedule.model';
import { getToggledVisibility, isPrivateVisibility } from '../domains/todo-visibility.model';
import type { RejectedTodoField } from '../domains/todo.error';
import { hasTodoPriority } from '../domains/todo.model';
import { useOpenTodoRepeatPicker } from '../hooks/use-open-todo-repeat-picker';
import type { TodoFormValues } from '../schemas/todo-form.schema';
import { formatTodoPeriod } from '../utils/todo-period.view-model';
import { TODO_PRIORITY_STYLE } from '../utils/todo-priority.view-model';
import { formatRepeatSummary } from '../utils/todo-repeat-summary.view-model';
import { TodoDatePicker } from './todo-date-picker';
import {
  getTodoMoreRows,
  TODO_MORE_OPTION_ROWS,
  type TodoMoreOption,
  TodoMoreOptions,
  type TodoMoreValue,
} from './todo-more-options';
import { TodoPriorityPicker } from './todo-priority-picker';
import { TodoTimePicker, type TodoTimeValue } from './todo-time-picker';

export type TodoScheduleChipsValue = TodoSchedule &
  TodoRepeatChoice &
  Pick<TodoFormValues, 'visibility' | 'categoryId' | 'priority' | 'reminderMinutes'>;

/** 칩 조각이 함께 받는 값. 칩은 자기 칸만 바꾼 값 전체를 돌려준다 */
interface ScheduleChipFieldProps<TValue extends TodoScheduleChipsValue> {
  value: TValue;
  onChange: (value: TValue) => void;
  /** 고르기 시트가 닫히기 시작할 때. 작성 시트는 여기서 제목 칸으로 키보드를 돌린다 */
  onPickerCloseStart?: () => void;
}

/** 칩이 지금 어떤 값인지. 모양만 바꾸고 누르면 같은 고르기가 열린다 */
interface ScheduleChipTone {
  /** 제목에서 읽어 채운 값이다 */
  isRead?: boolean;
  /** 이 값 때문에 저장하지 못했다 */
  isRejected?: boolean;
}

interface TodoScheduleChipsProps<
  TValue extends TodoScheduleChipsValue,
> extends ScheduleChipFieldProps<TValue> {
  /** 반복의 한 회차를 고친다. 날짜를 옮겨도 그 회차에만 적용돼 반복 규칙은 그대로 둔다 */
  isSeriesOccurrence?: boolean;
  /** 반복 규칙을 바꿀 수 없는 할 일은 반복 칩을 숨긴다 */
  canChangeRepeat?: boolean;
  /** 제목에서 읽은 일정. 읽은 칩은 채워 보인다 */
  titleSchedule?: Pick<TitleSchedule, 'startDate' | 'scheduledTime' | 'repeat'> | null;
  /** 저장을 막은 칸 */
  rejectedField?: RejectedTodoField | null;
  /** 저장을 막은 칩이 줄 안에서 놓인 가로 자리. 밀려 가려져 있으면 보이게 한다 */
  onRejectedChipReveal?: (x: number) => void;
}

/** 정한 값만 보이는 칩들. 정하지 않은 시간·반복·우선순위는 `TodoScheduleChips.More`에서 고른다 */
export function TodoScheduleChips<TValue extends TodoScheduleChipsValue>({
  isSeriesOccurrence,
  canChangeRepeat = true,
  titleSchedule,
  rejectedField,
  onRejectedChipReveal,
  ...field
}: TodoScheduleChipsProps<TValue>) {
  const { value } = field;

  return (
    // 창을 열 때는 이미 정한 칩이 그 자리에 있고, 쓰거나 고르는 중에 생긴 칩만 스며든다
    <LayoutAnimationConfig skipEntering>
      <ChipSlot>
        <TodoScheduleChips.Date
          {...field}
          isSeriesOccurrence={isSeriesOccurrence}
          isRead={titleSchedule?.startDate != null}
        />
      </ChipSlot>
      {TodoSchedulePolicy.findScheduledTime(value) != null && (
        <ChipSlot>
          <TodoScheduleChips.Time {...field} isRead={titleSchedule?.scheduledTime != null} />
        </ChipSlot>
      )}
      {canChangeRepeat && value.repeat != null && (
        <ChipSlot isRejected={rejectedField === 'repeat'} onReveal={onRejectedChipReveal}>
          <TodoScheduleChips.Repeat
            {...field}
            isRead={titleSchedule?.repeat != null}
            isRejected={rejectedField === 'repeat'}
          />
        </ChipSlot>
      )}
      {hasTodoPriority(value.priority) && (
        <ChipSlot>
          <TodoScheduleChips.Priority {...field} />
        </ChipSlot>
      )}
      <ChipSlot isRejected={rejectedField === 'categoryId'} onReveal={onRejectedChipReveal}>
        <TodoScheduleChips.Category {...field} isRejected={rejectedField === 'categoryId'} />
      </ChipSlot>
      <ChipSlot>
        <TodoScheduleChips.Visibility {...field} />
      </ChipSlot>
    </LayoutAnimationConfig>
  );
}

interface ChipSlotProps {
  isRejected?: boolean;
  onReveal?: (x: number) => void;
  children: ReactNode;
}

/** 앞에 칩이 생기거나 글자가 길어지면 뒤 칩이 튀지 않고 밀려난다. 저장을 막은 칩은 자기 자리를 알린다 */
function ChipSlot({ isRejected = false, onReveal, children }: ChipSlotProps) {
  const xRef = useRef(0);
  const reveal = useEffectEvent(() => onReveal?.(xRef.current));

  useEffect(() => {
    if (isRejected) {
      reveal();
    }
  }, [isRejected]);

  return (
    <Animated.View
      onLayout={({ nativeEvent }) => {
        xRef.current = nativeEvent.layout.x;
      }}
      entering={FadeIn.duration(ANIMATION.durationMs.normal)}
      layout={LinearTransition.duration(ANIMATION.durationMs.normal)}
    >
      {children}
    </Animated.View>
  );
}

interface ScheduleChipProps
  extends Omit<ComponentProps<typeof Button>, 'children' | 'size' | 'variant'>, ScheduleChipTone {
  icon: ReactNode;
  label: string;
}

/** 정한 값 하나를 보이고 누르면 고치는 칩 */
function ScheduleChip({
  icon,
  label,
  isRead = false,
  isRejected = false,
  className,
  ...props
}: ScheduleChipProps) {
  return (
    <Button
      size="sm"
      variant={isRead ? 'secondary' : 'tertiary'}
      accessibilityLabel={label}
      className={cn(isRejected && 'border-[1.5px] border-danger', className)}
      {...props}
    >
      {icon}
      <Button.Label>{label}</Button.Label>
    </Button>
  );
}

/** 칩과 같은 높이로 자리를 잡아 값을 읽은 뒤 칩 줄이 밀리지 않게 한다 */
function ScheduleChipLoading() {
  return <Skeleton className="h-9 w-24 rounded-full" />;
}
ScheduleChip.Loading = ScheduleChipLoading;

interface ScheduleChipIconProps extends Pick<ScheduleChipTone, 'isRead'> {
  Icon: StyledIcon;
  colorClassName?: string;
}

function ScheduleChipIcon({
  Icon,
  isRead = false,
  colorClassName = isRead ? 'text-accent-soft-foreground' : 'text-muted',
}: ScheduleChipIconProps) {
  const fontScaledSize = useFontScaledSize();
  // 칩 줄이 좁아 글자보다 덜 커진다
  const size = fontScaledSize(16, 0.3);

  return <Icon width={size} height={size} colorClassName={colorClassName} />;
}
ScheduleChip.Icon = ScheduleChipIcon;

type ValueLabelProps = Omit<ScheduleChipProps, 'icon'>;

/** 날짜 칩의 모양. 값만 받아 새 기능 소개의 예시 장면도 같은 칩을 그린다 */
function TodoScheduleChipsDateLabel(props: ValueLabelProps) {
  return (
    <ScheduleChip
      icon={<ScheduleChip.Icon Icon={CalendarIcon} isRead={props.isRead} />}
      {...props}
    />
  );
}
TodoScheduleChips.DateLabel = TodoScheduleChipsDateLabel;

interface TimeLabelProps extends ValueLabelProps {
  /** 미리 알림을 껐다. 울리지 않을 때만 알린다 */
  isMuted?: boolean;
}

function TodoScheduleChipsTimeLabel({ isMuted = false, ...props }: TimeLabelProps) {
  return (
    <ScheduleChip
      icon={<ScheduleChip.Icon Icon={isMuted ? BellOffIcon : ClockIcon} isRead={props.isRead} />}
      {...props}
    />
  );
}
TodoScheduleChips.TimeLabel = TodoScheduleChipsTimeLabel;

interface DateProps<TValue extends TodoScheduleChipsValue>
  extends ScheduleChipFieldProps<TValue>, Pick<ScheduleChipTone, 'isRead'> {
  isSeriesOccurrence?: boolean;
}

function TodoScheduleChipsDate<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
  isSeriesOccurrence = false,
  isRead,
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
      isRead={isRead}
      onPress={handlePress}
    />
  );
}
TodoScheduleChips.Date = TodoScheduleChipsDate;

/** 시간 칩. 누르면 시간과 미리 알림을 한 시트에서 고친다 */
function TodoScheduleChipsTime<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
  isRead,
}: ScheduleChipFieldProps<TValue> & Pick<ScheduleChipTone, 'isRead'>) {
  const { t } = useTranslation('todo');
  const openSheet = useOpenSheet();
  const dateFormatContext = useDateFormatContext();
  // 루트 overlay라 경계로 터지지 않게 Suspense 대신 상태로 읽는다. 읽지 못하면 설정 기본 표기다
  const { data: preference, isFetched } = useQuery(useGetPreferenceQueryOptions());
  const scheduledTime = TodoSchedulePolicy.findScheduledTime(value);

  if (scheduledTime == null) {
    return null;
  }
  // 설정을 읽는 동안 다른 표기로 먼저 보였다가 바뀌지 않게 카테고리 칩과 같은 자리 잡기를 보인다
  if (preference == null && !isFetched) {
    return <ScheduleChip.Loading />;
  }

  const label = formatHHmmTime(scheduledTime, selectTimeFormat(preference), dateFormatContext);
  const isMuted = isReminderTurnedOff(value.reminderMinutes);
  const reminderCount = (value.reminderMinutes ?? DEFAULT_TODO_REMINDER_MINUTES).length;
  const reminderLabel = isMuted
    ? t('reminders.off')
    : t('reminders.count', { count: reminderCount });

  const handlePress = async () => {
    const time = await openSheet<TodoTimeValue>(
      (close) => (
        <QueryErrorBoundary fallback={TodoTimePicker.Error}>
          <Suspense fallback={<TodoTimePicker.Loading />}>
            <TodoTimePicker
              startDate={value.startDate}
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
    <TodoScheduleChips.TimeLabel
      label={label}
      isMuted={isMuted}
      isRead={isRead}
      accessibilityLabel={`${label}, ${reminderLabel}`}
      onPress={handlePress}
    />
  );
}
TodoScheduleChips.Time = TodoScheduleChipsTime;

function TodoScheduleChipsPriority<TValue extends TodoScheduleChipsValue>({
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
    <Button
      size="sm"
      variant="tertiary"
      accessibilityLabel={t('priority.accessibility', { value: t(`priority.${priority}`) })}
      onPress={handlePress}
    >
      <ScheduleChip.Icon Icon={FlagFilledIcon} colorClassName={style.foreground} />
      {/* Button.Label은 크기와 글자색을 함께 바꾸지 못한다(heroui가 앱 크기 이름을 색으로 읽는다) */}
      <Text size="b3" weight="bold" className={style.foreground}>
        {style.code}
      </Text>
    </Button>
  );
}
TodoScheduleChips.Priority = TodoScheduleChipsPriority;

function TodoScheduleChipsRepeat<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
  isRead,
  isRejected,
}: ScheduleChipFieldProps<TValue> & ScheduleChipTone) {
  const openRepeatPicker = useOpenTodoRepeatPicker();
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();

  if (value.repeat == null) {
    return null;
  }

  const handlePress = async () => {
    const next = await openRepeatPicker(value, { onCloseStart: onPickerCloseStart });
    if (next != null) {
      onChange({ ...value, ...TodoSchedulePolicy.withRepeat(value, next) });
    }
  };

  return (
    <ScheduleChip
      icon={<ScheduleChip.Icon Icon={RepeatIcon} isRead={isRead} />}
      label={formatRepeatSummary(value.repeat, todayKey, dateFormatContext)}
      isRead={isRead}
      isRejected={isRejected}
      onPress={handlePress}
    />
  );
}
TodoScheduleChips.Repeat = TodoScheduleChipsRepeat;

/** 공개는 기본값이라 아이콘만 둔다. 비공개로 바꾸면 이름이 함께 보인다 */
function TodoScheduleChipsVisibility<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
}: Pick<ScheduleChipFieldProps<TValue>, 'value' | 'onChange'>) {
  const { t } = useTranslation('todo');
  const isPrivate = isPrivateVisibility(value.visibility);

  return (
    <Button
      size="sm"
      variant="tertiary"
      className={cn(!isPrivate && 'min-w-9 px-0')}
      accessibilityLabel={isPrivate ? t('chip.private') : t('chip.public')}
      onPress={() => onChange({ ...value, visibility: getToggledVisibility(value.visibility) })}
    >
      <ScheduleChip.Icon Icon={isPrivate ? LockIcon : FriendsIcon} />
      {isPrivate && <Button.Label>{t('chip.private')}</Button.Label>}
    </Button>
  );
}
TodoScheduleChips.Visibility = TodoScheduleChipsVisibility;

/** 루트 overlay에 그려지므로 칩 조회 실패가 앱 경계까지 올라가지 않게 칩만 숨긴다 */
function TodoScheduleChipsCategory<TValue extends TodoScheduleChipsValue>(
  props: CategoryChipProps<TValue>,
) {
  return (
    <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
      <Suspense fallback={<ScheduleChip.Loading />}>
        <CategoryChip {...props} />
      </Suspense>
    </QueryErrorBoundary>
  );
}
TodoScheduleChips.Category = TodoScheduleChipsCategory;

interface MoreProps<TValue extends TodoScheduleChipsValue> extends ScheduleChipFieldProps<TValue> {
  /** 이 창에서 고를 수 있는 값 */
  options: readonly TodoMoreOption[];
  /** 하위 할 일을 함께 쓰는 창에서만 넘긴다 */
  onSubTodosPress?: () => void;
}

/** 칩 줄 밖에 늘 보이는 "더 보기". 창마다 고를 수 있는 값이 다르다 */
function TodoScheduleChipsMore<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
  options,
  onSubTodosPress,
}: MoreProps<TValue>) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const openSheet = useOpenSheet();

  const handlePress = async () => {
    const next = await openSheet<TodoMoreValue>(
      (close) => (
        <TodoMoreOptions
          options={options}
          value={{
            ...value,
            priority: value.priority ?? 'NONE',
            reminderMinutes: value.reminderMinutes ?? null,
          }}
          onChange={close}
          onSubTodosPress={
            onSubTodosPress == null
              ? undefined
              : () => {
                  // 시트가 닫히기 시작하면 커서가 갈 칸을 정하므로 먼저 알린다
                  onSubTodosPress();
                  close();
                }
          }
        />
      ),
      { onCloseStart: onPickerCloseStart, hasFixedHeader: true },
    );
    if (next != null) {
      onChange({ ...value, ...next });
    }
  };

  return (
    <IconButton
      icon={
        <MoreIcon
          width={fontScaledSize(20)}
          height={fontScaledSize(20)}
          colorClassName="text-muted"
        />
      }
      accessibilityLabel={t('chip.more')}
      accessibilityHint={getTodoMoreRows(options, { hasSubTodos: onSubTodosPress != null })
        .map((row) => t(TODO_MORE_OPTION_ROWS[row].labelKey))
        .join(', ')}
      hitSlop={4}
      className="size-9 min-h-0 min-w-0 rounded-full"
      onPress={handlePress}
      testID="todo-chip-more"
    />
  );
}
TodoScheduleChips.More = TodoScheduleChipsMore;

type CategoryChipProps<TValue extends TodoScheduleChipsValue> = ScheduleChipFieldProps<TValue> &
  Pick<ScheduleChipTone, 'isRejected'>;

function CategoryChip<TValue extends TodoScheduleChipsValue>({
  value,
  onChange,
  onPickerCloseStart,
  isRejected,
}: CategoryChipProps<TValue>) {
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
    <ScheduleChip
      icon={
        <Box
          className={cn('size-2 rounded-full', category == null && 'bg-outline')}
          style={category == null ? undefined : { backgroundColor: category.color }}
        />
      }
      label={category?.name ?? t('chip.category')}
      isRejected={isRejected}
      onPress={handlePress}
    />
  );
}
