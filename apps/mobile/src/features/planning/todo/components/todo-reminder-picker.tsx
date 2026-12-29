import { TODO_REMINDER_LIMITS } from '@aido/api/vocabulary';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { MINUTE_MS } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import { fromEpochMs } from '@src/shared/date/instant';
import { type TimeOfDay, toTimeOfDay } from '@src/shared/date/time-of-day';
import { getZoneOffsetMs, toDateKey, toHHmm } from '@src/shared/date/zoned';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  CloseIcon,
  HStack,
  IconButton,
  openAndroidTimePicker,
  PlusIcon,
  SheetHeaderLayout,
  Text,
  TextButton,
  TimeSpinner,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback } from 'heroui-native';
import { useState } from 'react';
import { match } from 'ts-pattern';

import {
  canEditReminder,
  findAvailableReminderMinutes,
  findReminderIssue,
  findReminderMinutes,
  getEffectiveReminderMinutes,
  getReminderAtMs,
  isPastReminder,
  sortReminderMinutes,
} from '../domains/todo-reminder.model';
import { useTodoReminderClock } from '../hooks/use-todo-reminder-clock';
import { formatReminderOffset } from '../utils/todo-reminder.view-model';
import { PickerTitleBar } from './picker-title-bar';

const IS_IOS = process.env.EXPO_OS === 'ios';
const { MAX_COUNT, MIN_MINUTES } = TODO_REMINDER_LIMITS;
// 작은 외부 화면에서 시트 위쪽 확인 버튼을 시스템 상태 표시 아래에 둔다
const SHEET_HEIGHT_RATIO = 0.65;
const WHEEL_STYLE = { height: 132 };
const PLUS_ICON_SIZE = 20;

/** 지금 바꾸는 칸. 고른 시각이 알림 범위 밖이면 `minutes`가 null이고 칸의 값은 그대로다 */
interface PickingSlot {
  index: number;
  minutes: number | null;
}

interface TodoReminderPickerProps {
  startDate: DateKey;
  /** 할 일의 시각(HH:mm) */
  time: string;
  isRecurring: boolean;
  /** null은 기본 알림이다 */
  value: number[] | null;
  onChange: (value: number[] | null) => void;
  onCancel: () => void;
}

/** 목록에 없는 시각의 알림. 칸 하나를 고르고 바퀴로 바꾼다. "확인"을 눌러야 정해지고 돌아가면 버린다 */
export function TodoReminderPicker({
  value,
  onChange,
  onCancel,
  ...schedule
}: TodoReminderPickerProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const { timezone } = useDateFormatContext();
  const { height } = useAppWindow();
  const {
    data: { timeFormat },
  } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const { startsAtMs, nowMs, maxMinutes, startLabel, formatReminderTime } =
    useTodoReminderClock(schedule);
  const [draft, setDraft] = useState(value);
  const selected = getEffectiveReminderMinutes(draft);
  const [picking, setPicking] = useState<PickingSlot | null>(() => {
    // Android는 칸을 눌러야 시스템 시계가 뜬다. 바퀴가 있는 iOS만 바꿀 수 있는 첫 칸에서 시작한다
    const index = IS_IOS ? selected.findIndex((minutes) => minutes <= maxMinutes) : -1;
    const minutes = selected[index];
    return minutes == null ? null : { index, minutes };
  });

  const hasTimeLeft = MIN_MINUTES <= maxMinutes;
  const issue =
    picking == null && hasTimeLeft
      ? null
      : findReminderIssue(picking?.minutes ?? null, {
          others: selected.filter((_, index) => index !== picking?.index),
          maxMinutes,
        });
  const isBlocked = issue === 'duplicate' || issue === 'out-of-range';

  const getTimeBefore = (minutes: number) =>
    toTimeOfDay(toHHmm(fromEpochMs(getReminderAtMs(startsAtMs, minutes)), timezone));

  const changeSlot = (index: number, minutes: number | null) => {
    setPicking({ index, minutes });
    if (minutes != null && minutes <= maxMinutes) {
      setDraft([...selected.slice(0, index), minutes, ...selected.slice(index + 1)]);
    }
  };

  const pickTime = (index: number, picked: TimeOfDay) =>
    changeSlot(index, findReminderMinutes(startsAtMs, picked, timezone));

  const openSlot = async (index: number) => {
    const current = selected[index];
    // 새 칸과 지난 알림은 아직 고를 수 있는 분에서 시작한다
    const minutes =
      current != null && current <= maxMinutes
        ? current
        : findAvailableReminderMinutes(
            selected.filter((_, otherIndex) => otherIndex !== index),
            maxMinutes,
          );
    if (minutes == null) {
      return;
    }
    if (IS_IOS) {
      changeSlot(index, minutes);

      return;
    }
    const picked = await openAndroidTimePicker({ value: getTimeBefore(minutes), timeFormat });
    if (picked != null) {
      pickTime(index, picked);
    }
  };

  const removeSlot = (index: number) => {
    const rest = selected.filter((_, otherIndex) => otherIndex !== index);
    const [first] = rest;
    setDraft(rest);
    setPicking(
      IS_IOS && first != null && first <= maxMinutes ? { index: 0, minutes: first } : null,
    );
  };

  const restoreDefault = () => {
    setDraft(null);
    setPicking(null);
  };

  const hint = match(issue)
    .with('duplicate', () => t('reminders.duplicate'))
    .with('no-time', () => t('reminders.noTime'))
    .with('out-of-range', () =>
      t('reminders.range', {
        from: formatReminderTime(maxMinutes),
        to: formatReminderTime(MIN_MINUTES),
      }),
    )
    .with(null, () => t('reminders.relative', { time: startLabel, count: MAX_COUNT }))
    .exhaustive();

  // 범위가 자정이나 시계가 바뀌는 때에 걸치면 바퀴의 앞뒤를 막을 수 없어 고른 뒤에 알린다
  const first = fromEpochMs(startsAtMs - maxMinutes * MINUTE_MS);
  const last = fromEpochMs(startsAtMs - MIN_MINUTES * MINUTE_MS);
  const canBoundWheel =
    toDateKey(first, timezone) === toDateKey(last, timezone) &&
    getZoneOffsetMs(startsAtMs - maxMinutes * MINUTE_MS, timezone) ===
      getZoneOffsetMs(startsAtMs - MIN_MINUTES * MINUTE_MS, timezone);

  return (
    <Box style={{ flexShrink: 1, maxHeight: height * SHEET_HEIGHT_RATIO }}>
      <SheetHeaderLayout
        gap={8}
        header={
          <PickerTitleBar
            isNested
            title={t('reminders.title')}
            onCancel={onCancel}
            onConfirm={() => onChange(draft == null ? null : sortReminderMinutes(draft))}
            isConfirmDisabled={isBlocked}
          />
        }
      >
        <VStack gap={12}>
          <HStack gap={8}>
            {selected.map((minutes, index) => (
              <TodoReminderPicker.Item
                // 칸은 많아야 둘이고 자리로 구분한다
                key={index}
                time={formatReminderTime(minutes)}
                offset={formatReminderOffset(minutes)}
                isPast={isPastReminder({ startsAtMs, minutes, nowMs })}
                isSelected={picking?.index === index}
                isDisabled={!canEditReminder(minutes, { selected, maxMinutes })}
                onPress={() => openSlot(index)}
                onRemove={() => removeSlot(index)}
              />
            ))}
            {findAvailableReminderMinutes(selected, maxMinutes) != null && (
              <PressableFeedback
                accessibilityRole="button"
                onPress={() => openSlot(selected.length)}
                className="min-h-15 flex-1 items-center justify-center rounded-3xl bg-default px-3"
              >
                <HStack align="center" gap={6}>
                  <PlusIcon
                    width={fontScaledSize(PLUS_ICON_SIZE)}
                    height={fontScaledSize(PLUS_ICON_SIZE)}
                    colorClassName="text-muted"
                    faceColorClassName="text-default"
                  />
                  <Text size="b3" color="muted">
                    {t('reminders.add')}
                  </Text>
                </HStack>
              </PressableFeedback>
            )}
          </HStack>

          {IS_IOS && hasTimeLeft && picking != null && (
            <VStack align="center">
              <TimeSpinner
                {...(canBoundWheel && {
                  minimum: getTimeBefore(maxMinutes),
                  maximum: getTimeBefore(MIN_MINUTES),
                })}
                value={getTimeBefore(Math.min(selected[picking.index] ?? maxMinutes, maxMinutes))}
                timeFormat={timeFormat}
                accessibilityLabel={t('reminders.title')}
                onChange={(picked) => pickTime(picking.index, picked)}
                style={WHEEL_STYLE}
              />
            </VStack>
          )}

          <Text
            size="b4"
            weight={isBlocked ? 'bold' : 'medium'}
            color={isBlocked ? 'danger' : 'muted'}
            align="center"
            className="tabular-nums"
            accessibilityLiveRegion="polite"
          >
            {hint}
          </Text>

          {draft != null && (
            <TextButton
              size="sm"
              variant="underline"
              className="self-center"
              onPress={restoreDefault}
            >
              {t('reminders.reset')}
            </TextButton>
          )}
        </VStack>
      </SheetHeaderLayout>
    </Box>
  );
}

interface TodoReminderPickerItemProps {
  time: string;
  offset: string;
  isPast: boolean;
  /** 바퀴가 이 칸을 바꾸고 있다 */
  isSelected: boolean;
  isDisabled: boolean;
  onPress: () => void;
  onRemove: () => void;
}

function TodoReminderPickerItem({
  time,
  offset,
  isPast,
  isSelected,
  isDisabled,
  onPress,
  onRemove,
}: TodoReminderPickerItemProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack
      align="center"
      className={cn(
        'min-h-15 flex-1 rounded-3xl border-2 border-transparent bg-default',
        isSelected && 'border-accent bg-accent-soft',
      )}
    >
      <PressableFeedback
        accessibilityRole="button"
        accessibilityLabel={t('reminders.edit', { time, before: offset })}
        accessibilityState={{ disabled: isDisabled, selected: isSelected }}
        isDisabled={isDisabled}
        onPress={onPress}
        className="flex-1 justify-center py-2 pl-3"
      >
        <Text
          size="b2"
          weight="bold"
          color={isSelected ? 'accent' : 'default'}
          className="tabular-nums"
        >
          {time}
        </Text>
        <Text size="b4" color="muted">
          {isPast ? `${offset} · ${t('reminders.past')}` : offset}
        </Text>
      </PressableFeedback>
      <IconButton
        accessibilityLabel={t('reminders.remove', { time })}
        icon={
          <CloseIcon
            width={fontScaledSize(16)}
            height={fontScaledSize(16)}
            colorClassName="text-muted"
          />
        }
        onPress={onRemove}
      />
    </HStack>
  );
}
TodoReminderPicker.Item = TodoReminderPickerItem;
