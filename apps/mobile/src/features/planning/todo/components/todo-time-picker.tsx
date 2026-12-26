import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import type { DateKey } from '@src/shared/date/date-key';
import { formatHHmmTime } from '@src/shared/date/format/date-format';
import {
  isValidHHmm,
  type TimeOfDay,
  timeOfDayToHHmm,
  toTimeOfDay,
} from '@src/shared/date/time-of-day';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  BellIcon,
  BellOffIcon,
  HStack,
  isShortWindow,
  openAndroidTimePicker,
  QueryErrorFallback,
  SheetHeaderLayout,
  Text,
  TextButton,
  TextSkeleton,
  TimeSpinner,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { union } from 'es-toolkit';
import { PressableFeedback, Skeleton } from 'heroui-native';
import { useState } from 'react';

import {
  DEFAULT_TODO_TIME,
  QUICK_REMINDER_MINUTES,
  QUICK_TODO_TIMES,
} from '../constants/todo-default-time.constants';
import {
  getEffectiveReminderMinutes,
  isPastReminder,
  sortReminderMinutes,
  toggleReminderMinutes,
} from '../domains/todo-reminder.model';
import {
  type TodoReminderClockOptions,
  useTodoReminderClock,
} from '../hooks/use-todo-reminder-clock';
import { formatReminderOffset } from '../utils/todo-reminder.view-model';
import { PickerChips } from './picker-chips';
import { PickerTitleBar } from './picker-title-bar';
import { TodoReminderPicker } from './todo-reminder-picker';

const IS_IOS = process.env.EXPO_OS === 'ios';
const ALL_DAY_KEY = 'allDay';
/** 낮은 창에서는 바퀴를 다섯 줄에서 세 줄로 줄인다 */
const SHORT_WHEEL_STYLE = { height: 132 };

export interface TodoTimeValue {
  reminderMinutes: number[] | null;
  scheduledTime: string | null;
  isAllDay: boolean;
}

interface TodoTimePickerProps {
  /** 이 날 기준으로 울릴 수 있는 알림을 센다 */
  startDate: DateKey;
  isRecurring: boolean;
  value: TodoTimeValue;
  onChange: (value: TodoTimeValue) => void;
  onCancel: () => void;
  isConfirmDisabled?: boolean;
}

/** 시각과 미리 알림을 한 화면에서 고른다. 알림은 들어가지 않고 여기서 바로 켜고 끈다 */
export function TodoTimePicker({
  value,
  startDate,
  isRecurring,
  onChange,
  onCancel,
  isConfirmDisabled = false,
}: TodoTimePickerProps) {
  const { t } = useTranslation('todo');
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const dateFormatContext = useDateFormatContext();
  const isShort = isShortWindow(useAppWindow());
  const [isAllDay, setIsAllDay] = useState(value.isAllDay);
  const [time, setTime] = useState(toWheelTime(value.scheduledTime));
  const [reminderMinutes, setReminderMinutes] = useState(value.reminderMinutes);
  const [isPickingReminders, setIsPickingReminders] = useState(false);

  const { timeFormat } = preference;
  const schedule = { startDate, time, isRecurring };

  const pickTime = (picked: TimeOfDay) => {
    setTime(timeOfDayToHHmm(picked));
    setIsAllDay(false);
  };

  const handleAndroidTimePress = async () => {
    const picked = await openAndroidTimePicker({ value: toTimeOfDay(time), timeFormat });
    if (picked != null) {
      pickTime(picked);
    }
  };

  const handleConfirm = () =>
    onChange({
      scheduledTime: isAllDay ? null : time,
      isAllDay,
      reminderMinutes: isAllDay ? value.reminderMinutes : reminderMinutes,
    });

  if (isPickingReminders) {
    return (
      <TodoReminderPicker
        {...schedule}
        value={reminderMinutes}
        onCancel={() => setIsPickingReminders(false)}
        onChange={(next) => {
          setReminderMinutes(next);
          setIsPickingReminders(false);
        }}
      />
    );
  }

  return (
    <SheetHeaderLayout
      gap={8}
      header={
        <PickerTitleBar
          title={t('picker.timeTitle')}
          onCancel={onCancel}
          onConfirm={handleConfirm}
          isConfirmDisabled={isConfirmDisabled}
        />
      }
    >
      <VStack gap={16}>
        <PickerChips
          accessibilityLabel={t('picker.quickTimes')}
          selectedKeys={[isAllDay ? ALL_DAY_KEY : time]}
        >
          <PickerChips.Item
            id={ALL_DAY_KEY}
            label={t('picker.allDay')}
            onPress={() => setIsAllDay(true)}
          />
          {QUICK_TODO_TIMES.map((quickTime) => (
            <PickerChips.Item
              key={quickTime}
              id={quickTime}
              label={formatHHmmTime(quickTime, timeFormat, dateFormatContext)}
              onPress={() => pickTime(toTimeOfDay(quickTime))}
            />
          ))}
        </PickerChips>

        {IS_IOS ? (
          // 종일이어도 바퀴를 돌리면 그 시각이 된다
          <VStack align="center" className={cn(isAllDay && 'opacity-disabled')}>
            <TimeSpinner
              value={toTimeOfDay(time)}
              onChange={pickTime}
              timeFormat={timeFormat}
              accessibilityLabel={t('picker.timeTitle')}
              style={isShort && SHORT_WHEEL_STYLE}
            />
          </VStack>
        ) : (
          <PressableFeedback
            accessibilityRole="button"
            onPress={handleAndroidTimePress}
            className={cn(
              'min-h-14 items-center justify-center rounded-3xl bg-default',
              isAllDay && 'opacity-disabled',
            )}
          >
            <Text size="t3" weight="bold" className="tabular-nums">
              {formatHHmmTime(time, timeFormat, dateFormatContext)}
            </Text>
          </PressableFeedback>
        )}

        <ReminderToggles
          {...schedule}
          value={reminderMinutes}
          isAllDay={isAllDay}
          onChange={setReminderMinutes}
          onCustomPress={() => setIsPickingReminders(true)}
        />
      </VStack>
    </SheetHeaderLayout>
  );
}

TodoTimePicker.Error = QueryErrorFallback;

function TodoTimePickerLoading() {
  return (
    <SheetHeaderLayout gap={8} header={<TextSkeleton size="b1" className="w-24 self-center" />}>
      <VStack gap={16}>
        <HStack gap={8}>
          <Skeleton className="h-8.25 w-14 rounded-3xl" />
          <Skeleton className="h-8.25 w-22 rounded-3xl" />
          <Skeleton className="h-8.25 w-22 rounded-3xl" />
        </HStack>
        <Skeleton className="h-54 w-full rounded-3xl" />
        <TextSkeleton size="b3" className="w-32" />
      </VStack>
    </SheetHeaderLayout>
  );
}
TodoTimePicker.Loading = TodoTimePickerLoading;

interface ReminderTogglesProps extends TodoReminderClockOptions {
  value: number[] | null;
  /** 종일에는 알림이 없다. 자리는 그대로 두고 꺼서 시트 높이가 튀지 않게 한다 */
  isAllDay: boolean;
  onChange: (value: number[]) => void;
  onCustomPress: () => void;
}

/** 자주 쓰는 미리 알림을 바로 켜고 끄는 줄. 목록에 없는 시각은 "직접 고르기"로 들어간다 */
function ReminderToggles({
  value,
  isAllDay,
  onChange,
  onCustomPress,
  ...schedule
}: ReminderTogglesProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const { startsAtMs, nowMs, maxMinutes, formatReminderTime } = useTodoReminderClock(schedule);

  const selected = getEffectiveReminderMinutes(value);
  const hasPastReminder = selected.some((minutes) =>
    isPastReminder({ startsAtMs, minutes, nowMs }),
  );
  const times =
    selected.length === 0
      ? t('reminders.off')
      : sortReminderMinutes(selected).map(formatReminderTime).join(' · ');
  const reminderMinutes = union(QUICK_REMINDER_MINUTES, selected).sort((a, b) => a - b);
  const isSilent = isAllDay || selected.length === 0;
  const ReminderIcon = isSilent ? BellOffIcon : BellIcon;

  const getHint = () => {
    if (isAllDay) {
      return t('picker.reminderInfoAllDay');
    }
    if (maxMinutes === 0) {
      return t('reminders.noTime');
    }
    return hasPastReminder ? t('reminders.pastHint') : null;
  };
  const hint = getHint();

  return (
    <VStack gap={8}>
      <HStack
        gap={6}
        align="center"
        className="flex-wrap"
        accessible
        accessibilityLabel={t('reminders.summary', { times })}
      >
        <ReminderIcon
          width={fontScaledSize(18)}
          height={fontScaledSize(18)}
          colorClassName={cn(isSilent ? 'text-muted' : 'text-foreground')}
          faceColorClassName={cn(isSilent ? 'text-accent-face-muted' : 'text-accent-face')}
        />
        <Text size="b3" weight="bold">
          {t('reminders.title')}
        </Text>
        {!isAllDay && (
          <Text size="b4" color="muted" align="end" className="flex-1 tabular-nums">
            {times}
          </Text>
        )}
      </HStack>

      <PickerChips
        accessibilityLabel={t('reminders.title')}
        selectedKeys={isAllDay ? [] : selected.map(String)}
      >
        {reminderMinutes.map((minutes) => (
          <PickerChips.Item
            key={minutes}
            id={String(minutes)}
            role="checkbox"
            label={formatReminderOffset(minutes)}
            // 이미 지난 알림은 새로 켤 수 없고, 켜 둔 것은 끌 수 있다
            isDisabled={isAllDay || (maxMinutes < minutes && !selected.includes(minutes))}
            onPress={() => onChange(toggleReminderMinutes(selected, minutes))}
          />
        ))}
        <PickerChips.Item
          id="custom"
          role="button"
          label={t('reminders.custom')}
          isDisabled={isAllDay}
          onPress={onCustomPress}
        />
      </PickerChips>

      {/* 안내와 끄기는 있다 없다 해도 한 줄을 비워 둬 시트 높이가 바뀌지 않는다 */}
      <HStack gap={8} align="center" className="min-h-9">
        <Text size="b4" color="muted" className="flex-1" accessibilityLiveRegion="polite">
          {hint}
        </Text>
        {!isAllDay && selected.length > 0 && (
          <TextButton size="sm" variant="underline" onPress={() => onChange([])}>
            {t('reminders.clear')}
          </TextButton>
        )}
      </HStack>
    </VStack>
  );
}

/** 저장된 시각이 없거나 형식에 맞지 않으면 기본 시각에서 바퀴를 연다 */
function toWheelTime(time: string | null): string {
  return time != null && isValidHHmm(time) ? time : DEFAULT_TODO_TIME;
}
