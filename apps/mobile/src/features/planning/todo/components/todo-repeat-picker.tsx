import { DAY_OF_WEEK_MAP, TODO_REPEAT_MONTH_DAY_MAX } from '@aido/api/vocabulary';
import { zodResolver } from '@hookform/resolvers/zod';
import { useHaptics } from '@src/bootstrap/providers/di-context';
import { DAYS_PER_WEEK } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import { getDayOfWeekLabel, getDayOfWeekName } from '@src/shared/date/format/date-labels';
import { CALENDAR_DAYS_OF_WEEK } from '@src/shared/date/week-start';
import { useAndroidBackHandler } from '@src/shared/hooks/use-android-back-handler';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Box,
  Button,
  CheckIcon,
  HStack,
  SheetHeaderLayout,
  Text,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { chunk, compact, range, xor } from 'es-toolkit';
import { PressableFeedback, Separator, Tabs } from 'heroui-native';
import { useState } from 'react';
import { FormState, useForm, useWatch, Watch } from 'react-hook-form';
import { match } from 'ts-pattern';

import { toTodoRepeatFormValues } from '../apis/todo-repeat.mapper';
import {
  type TodoRepeat,
  type TodoRepeatEnd,
  TodoRepeatPolicy,
  type TodoRepeatPreset,
} from '../domains/todo-repeat.model';
import type { TodoRepeatChoice, TodoSchedule } from '../domains/todo-schedule.model';
import {
  TODO_REPEAT_FORM_FREQUENCIES,
  todoRepeatFormSchema,
  type TodoRepeatFormValues,
  toTodoRepeat,
} from '../schemas/todo-repeat-form.schema';
import { DAY_TYPE_COLOR, getPickerDayType } from '../utils/calendar-day.view-model';
import {
  findCustomRepeatSummary,
  formatRepeatSentence,
  getRepeatEndOptions,
  getRepeatPresetRow,
} from '../utils/todo-repeat-picker.view-model';
import { formatRepeatEnd } from '../utils/todo-repeat-summary.view-model';
import { DatePickerCalendar } from './date-picker-calendar';
import { PickerTitleBar } from './picker-title-bar';
import { TodoRepeatPreview } from './todo-repeat-preview';

/** 미리보기 한 줄에 놓는 가장 많은 날짜 */
const PREVIEW_DAY_COUNT = 5;
/** 1일부터 31일까지 한 줄에 일곱씩 */
const MONTH_DAY_ROWS = chunk(range(1, TODO_REPEAT_MONTH_DAY_MAX + 1), DAYS_PER_WEEK);

interface TodoRepeatPickerProps {
  value: TodoRepeatChoice;
  /** 시작일은 바꾸지 않고 그대로 돌려준다 */
  onChange: (value: Pick<TodoSchedule, 'startDate' | 'repeat'>) => void;
  onCancel: () => void;
}

/** 읽고 누르는 목록에서 바로 정하고, 목록에 없는 규칙만 한 단계 들어가 직접 고른다 */
export function TodoRepeatPicker({ value, onChange, onCancel }: TodoRepeatPickerProps) {
  const haptics = useHaptics();
  const startDate = value.occurrenceDate ?? value.startDate;
  const [isCustom, setIsCustom] = useState(false);
  const setRepeat = (repeat: TodoRepeat | null) => onChange({ startDate: value.startDate, repeat });

  if (isCustom) {
    return (
      <RepeatCustomForm
        value={value.repeat}
        startDate={startDate}
        onChange={setRepeat}
        onCancel={() => setIsCustom(false)}
      />
    );
  }

  return (
    <RepeatList
      value={value.repeat}
      startDate={startDate}
      onChange={(repeat) => {
        haptics.selection();
        setRepeat(repeat);
      }}
      onCustomPress={() => setIsCustom(true)}
      onCancel={onCancel}
    />
  );
}

interface RepeatListProps {
  value: TodoRepeat | null;
  startDate: DateKey;
  onChange: (repeat: TodoRepeat | null) => void;
  onCustomPress: () => void;
  onCancel: () => void;
}

function RepeatList({ value, startDate, onChange, onCustomPress, onCancel }: RepeatListProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const customSummary = findCustomRepeatSummary(value, todayKey, dateFormatContext);
  const preset = { value, startDate, onChange };

  return (
    <SheetHeaderLayout
      gap={8}
      header={<PickerTitleBar title={t('picker.repeatTitle')} onCancel={onCancel} />}
    >
      <VStack gap={6}>
        <VStack accessibilityRole="radiogroup">
          <RepeatChoice
            label={t('picker.repeatNone')}
            tone="neutral"
            isSelected={value == null}
            onPress={() => onChange(null)}
          />
          <RepeatPresetChoice preset="DAILY" {...preset} />
          <RepeatPresetChoice preset="WEEKLY" {...preset} />
          <RepeatPresetChoice preset="WEEKDAYS" {...preset} />
          <RepeatPresetChoice preset="WEEKENDS" {...preset} />
          <RepeatPresetChoice preset="MONTHLY" {...preset} />
        </VStack>
        <Separator className="mx-4" />
        <PressableFeedback
          accessibilityRole="button"
          accessibilityLabel={compact([t('picker.repeatCustom'), customSummary]).join(', ')}
          accessibilityState={{ selected: customSummary != null }}
          onPress={onCustomPress}
          className={cn(
            'min-h-13.5 flex-row items-center gap-2.5 rounded-3xl px-4 py-1',
            customSummary != null && 'bg-accent-soft',
          )}
        >
          <VStack className="flex-1">
            <Text
              size="b1"
              weight={customSummary == null ? 'semibold' : 'bold'}
              color={customSummary == null ? 'default' : 'accent'}
            >
              {t('picker.repeatCustom')}
            </Text>
            {customSummary != null && (
              <Text size="b4" color="accent" numberOfLines={2} className="tabular-nums">
                {customSummary}
              </Text>
            )}
          </VStack>
          <ArrowRightIcon
            width={fontScaledSize(18)}
            height={fontScaledSize(18)}
            colorClassName="text-muted"
          />
        </PressableFeedback>
      </VStack>
    </SheetHeaderLayout>
  );
}

interface RepeatPresetChoiceProps extends Pick<
  RepeatListProps,
  'value' | 'startDate' | 'onChange'
> {
  preset: TodoRepeatPreset;
}

function RepeatPresetChoice({ preset, value, startDate, onChange }: RepeatPresetChoiceProps) {
  const { i18n } = useTranslation();
  const { repeat, label, hint, isSelected } = getRepeatPresetRow(
    preset,
    { repeat: value, startDate },
    i18n.language,
  );

  return (
    <RepeatChoice
      label={label}
      hint={hint}
      isSelected={isSelected}
      onPress={() => onChange(repeat)}
    />
  );
}

interface RepeatChoiceProps {
  label: string;
  hint?: string | null;
  /** 반복하지 않는 줄은 골라도 강조색을 쓰지 않는다 */
  tone?: 'accent' | 'neutral';
  isSelected: boolean;
  onPress: () => void;
}

/** 누르면 바로 정해지는 한 줄 */
function RepeatChoice({
  label,
  hint = null,
  tone = 'accent',
  isSelected,
  onPress,
}: RepeatChoiceProps) {
  const fontScaledSize = useFontScaledSize();
  const isAccent = isSelected && tone === 'accent';

  return (
    <PressableFeedback
      accessibilityRole="radio"
      accessibilityLabel={compact([label, hint]).join(', ')}
      accessibilityState={{ checked: isSelected }}
      onPress={onPress}
      className={cn(
        'min-h-13.5 flex-row items-center gap-2.5 rounded-3xl px-4 py-1',
        isSelected && 'bg-default',
        isAccent && 'bg-accent-soft',
      )}
    >
      {/* 글자가 커지면 덧붙인 말이 아래 줄로 내려간다 */}
      <HStack align="baseline" className="flex-1 flex-wrap gap-x-2">
        <Text
          size="b1"
          weight={isSelected ? 'bold' : 'semibold'}
          color={isAccent ? 'accent' : 'default'}
        >
          {label}
        </Text>
        {hint != null && (
          <Text size="b4" color={isAccent ? 'accent' : 'muted'}>
            {hint}
          </Text>
        )}
      </HStack>
      {isSelected && (
        <CheckIcon
          width={fontScaledSize(20)}
          height={fontScaledSize(20)}
          colorClassName={cn('text-foreground', isAccent && 'text-accent-soft-foreground')}
        />
      )}
    </PressableFeedback>
  );
}

interface RepeatCustomFormProps {
  value: TodoRepeat | null;
  startDate: DateKey;
  /** 확인을 누를 때 한 번 부른다. 고르는 동안의 값은 속에서 갖고, 닫으면 버린다 */
  onChange: (repeat: TodoRepeat) => void;
  onCancel: () => void;
}

/** 얼마나 자주, 무슨 요일이나 며칠, 언제까지를 고른다. 고를 때마다 문장과 앞으로의 날이 함께 바뀐다 */
function RepeatCustomForm({ value, startDate, onChange, onCancel }: RepeatCustomFormProps) {
  const { t, i18n } = useTranslation(['todo', 'common']);
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const haptics = useHaptics();
  const [isPickingEnd, setIsPickingEnd] = useState(false);
  const form = useForm({
    resolver: zodResolver(todoRepeatFormSchema),
    defaultValues: toTodoRepeatFormValues(startDate, value),
  });
  const [frequency, end] = useWatch({ control: form.control, name: ['frequency', 'end'] });
  const repeat = useWatch({ control: form.control, compute: toTodoRepeat });
  // 문장, 앞으로의 날, 몇 번인지를 한 번 걸은 결과로 함께 그린다
  const preview =
    repeat == null ? null : TodoRepeatPolicy.getPreview(repeat, startDate, PREVIEW_DAY_COUNT);
  const endLabel = formatRepeatEnd(end, preview, {
    todayDateKey: todayKey,
    context: dateFormatContext,
  });
  const isMonthDayClamped = repeat != null && TodoRepeatPolicy.isRepeatMonthDayClamped(repeat);

  // 칸마다 검사하면 한 번 누를 때 여러 번 돈다. 값을 한꺼번에 넣고 한 번만 검사한다
  const setFormValues = async (next: Partial<TodoRepeatFormValues>) => {
    haptics.selection();
    form.setValues(next, { shouldDirty: true });
    await form.trigger();
  };

  const submitRepeat = form.handleSubmit((values) => {
    const next = toTodoRepeat(values);
    if (next != null) {
      onChange(next);
    }
  });

  // 시트도 뒤로 가기를 듣는다. 들어온 뒤에 구독해야 시트가 닫히지 않고 한 단계만 돌아간다
  useAndroidBackHandler({
    onBack: () => {
      if (isPickingEnd) {
        setIsPickingEnd(false);
      } else {
        onCancel();
      }
      return true;
    },
  });

  if (isPickingEnd) {
    return (
      <RepeatEndPicker
        value={end}
        startDate={startDate}
        onChange={async (next) => {
          setIsPickingEnd(false);
          await setFormValues({ end: next });
        }}
        onCancel={() => setIsPickingEnd(false)}
      />
    );
  }

  return (
    <SheetHeaderLayout
      gap={16}
      header={<PickerTitleBar isNested title={t('picker.repeatCustom')} onCancel={onCancel} />}
      footer={
        <FormState
          control={form.control}
          render={({ isValid }) => (
            <Button isDisabled={!isValid} onPress={() => submitRepeat()}>
              {t('common:actions.confirm')}
            </Button>
          )}
        />
      }
    >
      <VStack gap={16}>
        {/* 두 줄 자리를 늘 비워 요일을 더 골라도 아래 칸이 손가락 밑에서 움직이지 않는다 */}
        <Box className="min-h-14 justify-center">
          <Text size="t3" weight="bold" align="center" accessibilityLiveRegion="polite">
            {formatRepeatSentence(repeat, preview, i18n.language)}
          </Text>
        </Box>

        <TodoRepeatPreview preview={preview} />

        <Tabs
          value={frequency}
          accessibilityLabel={t('picker.repeatFrequency')}
          onValueChange={(next) => {
            const picked = TODO_REPEAT_FORM_FREQUENCIES.find((candidate) => candidate === next);
            if (picked != null) {
              setFormValues({ frequency: picked });
            }
          }}
        >
          <Tabs.List className="self-stretch">
            <Tabs.Indicator />
            <Tabs.Trigger value="DAILY" className="min-h-9 flex-1 px-1">
              <Tabs.Label numberOfLines={1}>{t('picker.repeatEveryDay')}</Tabs.Label>
            </Tabs.Trigger>
            <Tabs.Trigger value="WEEKLY" className="min-h-9 flex-1 px-1">
              <Tabs.Label numberOfLines={1}>{t('picker.repeatEveryWeek')}</Tabs.Label>
            </Tabs.Trigger>
            <Tabs.Trigger value="BIWEEKLY" className="min-h-9 flex-1 px-1">
              <Tabs.Label numberOfLines={1}>{t('picker.repeatEveryTwoWeeks')}</Tabs.Label>
            </Tabs.Trigger>
            <Tabs.Trigger value="MONTHLY" className="min-h-9 flex-1 px-1">
              <Tabs.Label numberOfLines={1}>{t('picker.repeatEveryMonth')}</Tabs.Label>
            </Tabs.Trigger>
          </Tabs.List>
        </Tabs>

        {match(frequency)
          .with('DAILY', () => null)
          .with('WEEKLY', 'BIWEEKLY', () => (
            <HStack>
              {CALENDAR_DAYS_OF_WEEK.map((day) => (
                <Watch
                  key={day}
                  control={form.control}
                  name="weekdays"
                  compute={(weekdays) => weekdays.includes(day)}
                  render={(isSelected) => (
                    <DayChoice
                      role="checkbox"
                      label={getDayOfWeekName(day, i18n.language)}
                      dayOfWeek={DAY_OF_WEEK_MAP[day]}
                      isSelected={isSelected}
                      onPress={() =>
                        setFormValues({ weekdays: xor(form.getValues('weekdays'), [day]) })
                      }
                    >
                      {getDayOfWeekLabel(day, i18n.language)}
                    </DayChoice>
                  )}
                />
              ))}
            </HStack>
          ))
          .with('MONTHLY', () => (
            <VStack accessibilityRole="radiogroup">
              {MONTH_DAY_ROWS.map((monthDays) => (
                <HStack key={monthDays[0]}>
                  {monthDays.map((monthDay) => (
                    <Watch
                      key={monthDay}
                      control={form.control}
                      name="monthDay"
                      compute={(selected) => selected === monthDay}
                      render={(isSelected) => (
                        <DayChoice
                          role="radio"
                          label={t('picker.repeatMonthDay', { day: monthDay })}
                          isSelected={isSelected}
                          onPress={() => setFormValues({ monthDay })}
                        >
                          {String(monthDay)}
                        </DayChoice>
                      )}
                    />
                  ))}
                  {/* 마지막 줄도 일곱 칸 폭을 지킨다 */}
                  {range(DAYS_PER_WEEK - monthDays.length).map((emptyIndex) => (
                    <Box key={emptyIndex} className="flex-1" />
                  ))}
                </HStack>
              ))}
              <Text size="b4" color="muted" align="center" className="min-h-5">
                {isMonthDayClamped && t('repeat.monthEndHint')}
              </Text>
            </VStack>
          ))
          .exhaustive()}

        <VStack>
          <Separator />
          <PressableFeedback
            accessibilityRole="button"
            accessibilityLabel={`${t('picker.repeatEnd')}, ${endLabel}`}
            onPress={() => setIsPickingEnd(true)}
            className="min-h-13.5 flex-row items-center gap-2"
          >
            <Text size="b1" weight="semibold">
              {t('picker.repeatEnd')}
            </Text>
            <Text size="b2" color="muted" align="end" className="flex-1 tabular-nums">
              {endLabel}
            </Text>
            <ArrowRightIcon
              width={fontScaledSize(18)}
              height={fontScaledSize(18)}
              colorClassName="text-muted"
            />
          </PressableFeedback>
        </VStack>
      </VStack>
    </SheetHeaderLayout>
  );
}

interface DayChoiceProps {
  /** 요일은 여럿을 켜고 끄고, 며칠은 하나만 고른다 */
  role: 'checkbox' | 'radio';
  label: string;
  /** 요일이면 주말을 달력과 같은 색으로 쓴다 */
  dayOfWeek?: number | null;
  isSelected: boolean;
  onPress: () => void;
  children: string;
}

function DayChoice({ role, label, dayOfWeek, isSelected, onPress, children }: DayChoiceProps) {
  const dayType = getPickerDayType({ dayOfWeek, isSelected, isToday: false });

  return (
    <PressableFeedback
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ checked: isSelected }}
      onPress={onPress}
      className="h-11 flex-1 items-center justify-center"
    >
      {/* 바탕이 나중에 붙어도 둥글게 처음부터 뷰로 둔다(Android) */}
      <Box
        collapsable={false}
        className={cn(
          'size-10 items-center justify-center rounded-full',
          role === 'checkbox' && 'bg-default',
          isSelected && 'bg-accent',
        )}
      >
        <Text
          size="b2"
          weight={isSelected ? 'bold' : 'semibold'}
          color={DAY_TYPE_COLOR[dayType]}
          numberOfLines={1}
          className="tabular-nums"
        >
          {children}
        </Text>
      </Box>
    </PressableFeedback>
  );
}

interface RepeatEndPickerProps {
  value: TodoRepeatEnd;
  startDate: DateKey;
  onChange: (end: TodoRepeatEnd) => void;
  onCancel: () => void;
}

/** 계속 반복할지, 어느 날까지인지. 어느 쪽이든 누르면 정해지고 앞 단계로 돌아간다 */
function RepeatEndPicker({ value, startDate, onChange, onCancel }: RepeatEndPickerProps) {
  const { t } = useTranslation('todo');
  const todayKey = useTodayKey();
  const { isForever, date, minimum } = getRepeatEndOptions(value, {
    startDate,
    todayDateKey: todayKey,
  });

  return (
    <SheetHeaderLayout
      gap={8}
      header={<PickerTitleBar isNested title={t('picker.repeatEnd')} onCancel={onCancel} />}
    >
      <VStack gap={12}>
        <RepeatChoice
          label={t('picker.repeatForever')}
          isSelected={isForever}
          onPress={() => onChange({ type: 'NEVER' })}
        />
        <DatePickerCalendar
          value={date}
          onChange={(selected) => onChange({ type: 'UNTIL', date: selected })}
          minimum={minimum}
        />
      </VStack>
    </SheetHeaderLayout>
  );
}
