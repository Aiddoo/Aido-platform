import { DEFAULT_TODO_REMINDER_MINUTES, TODO_REMINDER_LIMITS } from '@aido/api/vocabulary';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { MINUTE_MS, MINUTES_PER_HOUR } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import { formatHHmmTime, type TimeFormat } from '@src/shared/date/format/date-format';
import { fromEpochMs, toEpochMs } from '@src/shared/date/instant';
import {
  isValidHHmm,
  type TimeOfDay,
  timeOfDayToHHmm,
  toTimeOfDay,
} from '@src/shared/date/time-of-day';
import { getZoneOffsetMs, toDateKey, toHHmm, toZonedInstant } from '@src/shared/date/zoned';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  ListRow,
  openAndroidTimePicker,
  QueryErrorFallback,
  SheetHeaderLayout,
  ArrowRightIcon,
  BellDuoIcon,
  HStack,
  CloseIcon,
  EditIcon,
  PlusIcon,
  SegmentTabTrigger,
  Text,
  TextSkeleton,
  TimeSpinner,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Tabs, PressableFeedback, Skeleton } from 'heroui-native';
import { useState } from 'react';

import { DEFAULT_TODO_TIME } from '../constants/todo-default-time.constants';
import {
  findAvailableReminderMinutes,
  findReminderMinutes,
  getMaxReminderMinutes,
  isPastReminder,
} from '../domains/todo-reminder.model';
import { PickerTitleBar } from './picker-title-bar';

const IS_IOS = process.env.EXPO_OS === 'ios';

export interface TodoTimeValue {
  reminderMinutes?: number[] | null;
  scheduledTime: string | null;
  isAllDay: boolean;
}

interface TodoTimePickerProps {
  isRecurring: boolean;
  initialView?: 'time' | 'reminders';
  value: TodoTimeValue & { startDate: DateKey };
  onChange: (value: TodoTimeValue) => void;
  onCancel: () => void;
  isConfirmDisabled?: boolean;
}

export function TodoTimePicker({
  initialView = 'time',
  value,
  isRecurring,
  onChange,
  onCancel,
  isConfirmDisabled = false,
}: TodoTimePickerProps) {
  const { scheduledTime, isAllDay } = value;
  const { t } = useTranslation('todo');
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const dateFormatContext = useDateFormatContext();
  const [localIsAllDay, setLocalIsAllDay] = useState(isAllDay);
  const [localTime, setLocalTime] = useState<string>(scheduledTime ?? DEFAULT_TODO_TIME);
  const [reminderMinutes, setReminderMinutes] = useState(value.reminderMinutes);
  const [editingReminders, setEditingReminders] = useState(initialView === 'reminders');
  const spinnerTime = toSpinnerTime(localTime);
  const { timezone } = dateFormatContext;
  const { timeFormat } = preference;
  const startsAtMs = toEpochMs(
    toZonedInstant({ date: value.startDate, time: timeOfDayToHHmm(spinnerTime), timezone }),
  );
  const nowMs = toEpochMs(useMinuteNow());
  const scheduledLabel = formatHHmmTime(
    toHHmm(fromEpochMs(startsAtMs), timezone),
    timeFormat,
    dateFormatContext,
  );
  const formatReminder = (minutes: number) => {
    const instant = fromEpochMs(startsAtMs - minutes * MINUTE_MS);
    const formatted = formatHHmmTime(toHHmm(instant, timezone), timeFormat, dateFormatContext);
    return toDateKey(instant, timezone) < value.startDate
      ? t('reminders.previous', { time: formatted })
      : formatted;
  };
  const selected = reminderMinutes ?? DEFAULT_TODO_REMINDER_MINUTES;
  const summary =
    selected.length > 0 ? selected.map(formatReminder).join(' · ') : t('reminders.off');
  const hasPastReminder = selected.some((minutes) => isPastReminder(startsAtMs, minutes, nowMs));
  if (editingReminders) {
    return (
      <ReminderSettings
        value={reminderMinutes}
        maxMinutes={getMaxReminderMinutes(startsAtMs, nowMs, isRecurring)}
        startsAtMs={startsAtMs}
        nowMs={nowMs}
        scheduledLabel={scheduledLabel}
        formatReminder={formatReminder}
        timeFormat={timeFormat}
        onCancel={initialView === 'reminders' ? onCancel : () => setEditingReminders(false)}
        onConfirm={(next) => {
          if (initialView === 'reminders') {
            onChange({ scheduledTime, isAllDay, reminderMinutes: next });
            return;
          }
          setReminderMinutes(next);
          setEditingReminders(false);
        }}
      />
    );
  }

  const handleConfirm = () => {
    onChange({
      scheduledTime: localIsAllDay ? null : localTime,
      isAllDay: localIsAllDay,
      reminderMinutes: localIsAllDay ? value.reminderMinutes : reminderMinutes,
    });
  };

  const handleAndroidTimePress = async () => {
    const picked = await openAndroidTimePicker({
      value: spinnerTime,
      timeFormat: preference.timeFormat,
    });
    if (picked != null) {
      setLocalTime(timeOfDayToHHmm(picked));
    }
  };

  return (
    <SheetHeaderLayout
      gap={24}
      header={
        <PickerTitleBar
          title={t('picker.timeTitle')}
          onCancel={onCancel}
          onConfirm={handleConfirm}
          isConfirmDisabled={isConfirmDisabled}
        />
      }
    >
      <VStack gap={12}>
        <Tabs
          value={localIsAllDay ? 'allDay' : 'timed'}
          onValueChange={(next) => setLocalIsAllDay(next === 'allDay')}
        >
          <Tabs.List className="self-stretch">
            <Tabs.Indicator />
            <SegmentTabTrigger style={{ flex: 1, minHeight: 42 }} value="allDay" size="b2">
              {t('picker.allDay')}
            </SegmentTabTrigger>
            <SegmentTabTrigger style={{ flex: 1, minHeight: 42 }} value="timed" size="b2">
              {t('picker.selectTime')}
            </SegmentTabTrigger>
          </Tabs.List>
        </Tabs>
        {localIsAllDay ? (
          <Text size="b3" shade={6} className="py-3 text-center">
            {t('picker.reminderInfoAllDay')}
          </Text>
        ) : (
          <>
            {IS_IOS ? (
              <Box className="items-center">
                <TimeSpinner
                  value={spinnerTime}
                  onChange={(picked) => setLocalTime(timeOfDayToHHmm(picked))}
                  timeFormat={timeFormat}
                  accessibilityLabel={t('picker.timeTitle')}
                />
              </Box>
            ) : (
              <PressableFeedback
                onPress={handleAndroidTimePress}
                className="min-h-12 items-center justify-center rounded-xl bg-gray-1 dark:bg-gray-2"
              >
                <Text size="b1" tone="brand" weight="medium">
                  {scheduledLabel}
                </Text>
              </PressableFeedback>
            )}
            <PressableFeedback
              accessibilityRole="button"
              accessibilityLabel={t('reminders.summary', { times: summary })}
              onPress={() => setEditingReminders(true)}
              className="rounded-xl bg-gray-1 px-4 py-3 dark:bg-gray-2"
            >
              <HStack gap={10} align="center">
                <BellDuoIcon width={18} height={18} colorClassName="text-gray-6" />
                <HStack className="flex-1 flex-wrap justify-between" gap={6} align="center">
                  <Text size="b2" weight="medium">
                    {t('reminders.title')}
                  </Text>
                  <Text size="b3" shade={7}>
                    {summary}
                  </Text>
                </HStack>
                <ArrowRightIcon width={16} height={16} colorClassName="text-gray-5" />
              </HStack>
            </PressableFeedback>
            <Text
              size="b4"
              shade={6}
              className="px-2"
              aria-hidden={!hasPastReminder}
              style={{ opacity: hasPastReminder ? 1 : 0 }}
            >
              {t('reminders.pastHint')}
            </Text>
          </>
        )}
      </VStack>
    </SheetHeaderLayout>
  );
}

TodoTimePicker.Error = QueryErrorFallback;

TodoTimePicker.Loading = function Loading() {
  return (
    <SheetHeaderLayout gap={24} header={<TextSkeleton size="b2" className="w-24 self-center" />}>
      <VStack className="overflow-hidden rounded-xl bg-gray-1 px-1 py-2 dark:bg-gray-2" gap={8}>
        <ListRow
          contents={<TextSkeleton size="b1" className="w-16" />}
          right={<Skeleton className="h-6 w-12 rounded-full" />}
          horizontalPadding="medium"
          verticalPadding="medium"
        />
        <ListRow
          contents={<TextSkeleton size="b1" className="w-16" />}
          right={<TextSkeleton size="b1" className="w-16" />}
          horizontalPadding="medium"
          verticalPadding="medium"
        />
      </VStack>
    </SheetHeaderLayout>
  );
};

/** 저장된 시각이 형식에 맞지 않으면 기본 시각에서 휠을 연다 */
function toSpinnerTime(time: string): TimeOfDay {
  return toTimeOfDay(isValidHHmm(time) ? time : DEFAULT_TODO_TIME);
}

// 작은 외부 화면에서 시트 위쪽 확인 버튼을 시스템 상태 표시 아래에 둔다.
const REMINDER_SHEET_HEIGHT_RATIO = 0.65;

interface ReminderSettingsProps {
  value: TodoTimeValue['reminderMinutes'];
  startsAtMs: number;
  maxMinutes: number;
  nowMs: number;
  scheduledLabel: string;
  formatReminder: (minutes: number) => string;
  timeFormat: TimeFormat;
  onCancel: () => void;
  onConfirm: (value: TodoTimeValue['reminderMinutes']) => void;
}

function ReminderSettings({
  value,
  startsAtMs,
  maxMinutes,
  nowMs,
  scheduledLabel,
  formatReminder,
  timeFormat,
  onCancel,
  onConfirm,
}: ReminderSettingsProps) {
  const { t } = useTranslation('todo');
  const { timezone } = useDateFormatContext();
  const [draft, setDraft] = useState(value);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [isOutOfRange, setIsOutOfRange] = useState(false);
  const selected: readonly number[] = draft ?? DEFAULT_TODO_REMINDER_MINUTES;
  const activeMinutes = editingIndex == null ? undefined : selected[editingIndex];
  const { MAX_COUNT, MIN_MINUTES } = TODO_REMINDER_LIMITS;
  const availableMinutes = findAvailableReminderMinutes(selected, maxMinutes);
  const canEdit = maxMinutes >= MIN_MINUTES;
  const hasDuplicate = new Set(selected).size !== selected.length;
  const isInvalid = hasDuplicate || (canEdit && isOutOfRange);
  const { height } = useAppWindow();
  const first = fromEpochMs(startsAtMs - maxMinutes * MINUTE_MS);
  const last = fromEpochMs(startsAtMs - MIN_MINUTES * MINUTE_MS);
  const canBoundWheel =
    toDateKey(first, timezone) === toDateKey(last, timezone) &&
    getZoneOffsetMs(toEpochMs(first), timezone) === getZoneOffsetMs(toEpochMs(last), timezone);
  const getTime = (minutes: number) =>
    toTimeOfDay(toHHmm(fromEpochMs(startsAtMs - minutes * MINUTE_MS), timezone));

  const replaceReminders = (minutes: number[] | null) => {
    setDraft(minutes);
    setEditingIndex(null);
    setIsOutOfRange(false);
  };
  const updateReminder = (index: number, minutes: number | null) => {
    if (minutes == null || minutes > maxMinutes) {
      setIsOutOfRange(true);
      return;
    }
    const next = [...selected];
    next[index] = minutes;
    setDraft(next);
    setIsOutOfRange(false);
  };
  const editReminder = async (index: number) => {
    const current = selected[index];
    const initialMinutes =
      current != null && current <= maxMinutes
        ? current
        : findAvailableReminderMinutes(
            selected.filter((_, otherIndex) => otherIndex !== index),
            maxMinutes,
          );
    if (initialMinutes == null) {
      return;
    }
    setIsOutOfRange(false);
    if (IS_IOS) {
      setEditingIndex(index === editingIndex ? null : index);
      if (editingIndex !== index && (current == null || current > maxMinutes)) {
        updateReminder(index, initialMinutes);
      }
      return;
    }
    const picked = await openAndroidTimePicker({ value: getTime(initialMinutes), timeFormat });
    if (picked != null) {
      updateReminder(index, findReminderMinutes(startsAtMs, picked, timezone));
    }
  };
  const formatOffset = (minutes: number) =>
    minutes === MINUTES_PER_HOUR ? t('reminders.hour') : t('reminders.minutes', { minutes });
  const getReminderHint = () => {
    if (hasDuplicate) {
      return t('reminders.duplicate');
    }
    if (!canEdit) {
      return t('reminders.noTime');
    }
    if (isOutOfRange) {
      return t('reminders.range', {
        from: formatReminder(maxMinutes),
        to: formatReminder(MIN_MINUTES),
      });
    }
    return t('reminders.relative', { time: scheduledLabel, count: MAX_COUNT });
  };
  const save = () => {
    if (!isInvalid) {
      onConfirm(draft == null ? draft : [...draft].sort((a, b) => b - a));
    }
  };
  return (
    <Box style={{ flexShrink: 1, maxHeight: height * REMINDER_SHEET_HEIGHT_RATIO }}>
      <SheetHeaderLayout
        gap={16}
        header={
          <PickerTitleBar
            title={t('reminders.title')}
            onCancel={onCancel}
            onConfirm={save}
            isConfirmDisabled={isInvalid}
          />
        }
      >
        <VStack gap={8}>
          <Text
            size="b3"
            tone={isInvalid ? 'danger' : 'neutral'}
            shade={6}
            className="px-2 tabular-nums"
            accessibilityLiveRegion="polite"
          >
            {getReminderHint()}
          </Text>
          <VStack className="rounded-xl bg-gray-1 px-3 dark:bg-gray-2">
            {selected.map((minutes, index) => {
              const label = formatReminder(minutes);
              const isPast = isPastReminder(startsAtMs, minutes, nowMs);
              const active = editingIndex === index;
              const editable =
                canEdit &&
                (!isPast || selected.filter((other) => other <= maxMinutes).length < maxMinutes);
              const before = formatOffset(minutes);
              return (
                <HStack key={index} align="center">
                  <PressableFeedback
                    accessibilityRole="button"
                    accessibilityLabel={t('reminders.edit', { time: label, before })}
                    isDisabled={!editable}
                    accessibilityState={{ disabled: !editable, expanded: active }}
                    onPress={() => editReminder(index)}
                    className="min-h-12 flex-1 justify-center py-2"
                  >
                    <HStack gap={8} align="center" className="flex-wrap">
                      <Text
                        size="b2"
                        weight="semibold"
                        tone={active ? 'brand' : 'neutral'}
                        className="tabular-nums"
                      >
                        {label}
                      </Text>
                      <Text size="b3" shade={6} className="tabular-nums">
                        {before}
                      </Text>
                      {editable && !active && (
                        <EditIcon width={14} height={14} colorClassName="text-gray-5" />
                      )}
                      {isPast && (
                        <Text size="b4" shade={6}>
                          {t('reminders.past')}
                        </Text>
                      )}
                    </HStack>
                  </PressableFeedback>
                  <PressableFeedback
                    accessibilityRole="button"
                    accessibilityLabel={t('reminders.remove', { time: label })}
                    className="size-11 items-center justify-center"
                    onPress={() => replaceReminders(selected.filter((_, i) => index !== i))}
                  >
                    <CloseIcon width={16} height={16} colorClassName="text-gray-6" />
                  </PressableFeedback>
                </HStack>
              );
            })}
            {availableMinutes != null && (
              <PressableFeedback
                accessibilityRole="button"
                onPress={() => editReminder(selected.length)}
                className="min-h-12 justify-center"
              >
                <HStack align="center" gap={6}>
                  <PlusIcon width={16} height={16} colorClassName="text-main" />
                  <Text size="b2" tone="brand" weight="medium">
                    {t('reminders.add')}
                  </Text>
                </HStack>
              </PressableFeedback>
            )}
          </VStack>
          {IS_IOS && canEdit && editingIndex != null && activeMinutes != null && (
            <Box className="items-center">
              <TimeSpinner
                minimum={canBoundWheel ? getTime(maxMinutes) : undefined}
                maximum={canBoundWheel ? getTime(MIN_MINUTES) : undefined}
                value={getTime(Math.min(activeMinutes, maxMinutes))}
                timeFormat={timeFormat}
                accessibilityLabel={t('reminders.title')}
                onChange={(picked) =>
                  updateReminder(editingIndex, findReminderMinutes(startsAtMs, picked, timezone))
                }
              />
            </Box>
          )}
          {(editingIndex == null || !IS_IOS) && (
            <HStack className="flex-wrap justify-between gap-2 px-2" align="center">
              {draft != null && (
                <PressableFeedback
                  className="min-h-11 justify-center"
                  onPress={() => replaceReminders(null)}
                >
                  <Text size="b3" shade={7}>
                    {t('reminders.reset')}
                  </Text>
                </PressableFeedback>
              )}
              {selected.length > 0 && (
                <PressableFeedback
                  className="min-h-11 justify-center"
                  onPress={() => replaceReminders([])}
                >
                  <Text size="b3" shade={7}>
                    {t('reminders.clear')}
                  </Text>
                </PressableFeedback>
              )}
            </HStack>
          )}
        </VStack>
      </SheetHeaderLayout>
    </Box>
  );
}
