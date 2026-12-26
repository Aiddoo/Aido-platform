import type { WeatherRescheduleReason } from '@aido/api/vocabulary';
import { zodResolver } from '@hookform/resolvers/zod';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodosByDateQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { getNowInstant } from '@src/shared/date/clock';
import { formatClockTime, formatHHmmTime } from '@src/shared/date/format/date-format';
import type { Instant } from '@src/shared/date/instant';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { useAppTheme } from '@src/shared/providers/theme-provider';
import {
  BottomSheet,
  Button,
  Grid,
  HStack,
  QueryErrorBoundary,
  QueryErrorFallback,
  Result,
  RouteBottomSheet,
  Spacing,
  Text,
  TextSkeleton,
  useAppToast,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import {
  usePrefetchQuery,
  useQueries,
  useSuspenseQueries,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { PressableFeedback, RadioGroup, Skeleton, useRadioGroup } from 'heroui-native';
import { type ComponentProps, Suspense } from 'react';
import { Controller, useForm, type UseFormReturn, useFormState, useWatch } from 'react-hook-form';
import { match } from 'ts-pattern';

import { toWeatherBriefingTodo } from '../apis/weather-briefing.mapper';
import { toScheduleChanges } from '../apis/weather-reschedule.mapper';
import { ScheduleChangePolicy } from '../domains/schedule-change.model';
import type { WeatherForecastTodo } from '../domains/weather-briefing.model';
import {
  filterByUpcomingOption,
  WeatherReportBriefingPolicy,
  type WeatherRescheduleOption,
} from '../domains/weather-report-briefing.model';
import { WeatherReschedulePolicy } from '../domains/weather-reschedule.model';
import { useRescheduleTodos } from '../hooks/use-reschedule-todos';
import { useTemperatureUnit } from '../hooks/use-temperature-unit';
import {
  useWeatherRescheduleReason,
  useWeatherRescheduleTodoIds,
} from '../hooks/use-weather-reschedule-params';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import {
  toSelectionKey,
  type WeatherRescheduleFormValues,
  weatherRescheduleFormSchema,
} from '../schemas/weather-reschedule-form.schema';
import {
  getRescheduleCopyKeys,
  toPrecipitationCondition,
} from '../utils/weather-labels.view-model';
import { formatTemperature } from '../utils/weather-temperature.view-model';
import { WeatherAttribution } from './weather-attribution';
import { WeatherIcon } from './weather-icon';

const WEATHER_HREF = '/weather';
const LOADING_TODO_COUNT = 2;
const FORECAST_ICON_SIZE = 20;
/** 이보다 좁은 창은 '오전 11:00' 세 칸이 한 줄에 들어가지 않는다 */
const THREE_SLOT_MIN_WIDTH = 390;
/** 고르는 시각 칸과 '그대로' 칸의 같은 모양 */
const TIME_SLOT_CLASS =
  'min-h-12 grow items-center justify-center rounded-field bg-default px-1 py-1.5';

type RescheduleForm = UseFormReturn<WeatherRescheduleFormValues>;

/** 시트가 폼을 갖는다. 목록에서 빠진 할 일의 선택은 함께 지운다(shouldUnregister) */
export function WeatherRescheduleBottomSheet() {
  const { resolvedTheme } = useAppTheme();
  const form = useForm({
    resolver: zodResolver(weatherRescheduleFormSchema),
    defaultValues: { selections: {} },
    shouldUnregister: true,
  });

  return (
    <RouteBottomSheet
      fallbackHref={WEATHER_HREF}
      loading={<WeatherRescheduleBottomSheet.Loading />}
      footer={(sheet) => (
        // 시트도 Apple 날씨 데이터를 보여 주므로 주 버튼 위에 출처 표기를 고정한다. 바탕은 앱 테마를 따른다
        <VStack gap={8}>
          {/* 출처 표기는 보조 정보라 불러오지 못하면 시트를 막지 않고 자리를 비운다. */}
          <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
            <Suspense fallback={<WeatherAttribution.Loading />}>
              <WeatherAttribution background={resolvedTheme} />
            </Suspense>
          </QueryErrorBoundary>
          <RescheduleSubmitButton form={form} onClose={() => sheet.close()} />
        </VStack>
      )}
    >
      {(sheet) => sheet.isOpen && <RescheduleTodoList form={form} onClose={() => sheet.close()} />}
    </RouteBottomSheet>
  );
}

function WeatherRescheduleBottomSheetLoading() {
  return (
    <VStack className="px-4 pb-2">
      <TextSkeleton size="t3" className="w-40 self-center" />
      <Spacing size={20} />
      <VStack gap={24}>
        {range(LOADING_TODO_COUNT).map((index) => (
          <VStack key={index} gap={12}>
            <TextSkeleton size="b2" className="w-1/2" />
            <Skeleton className="h-12 rounded-field" />
          </VStack>
        ))}
      </VStack>
    </VStack>
  );
}
WeatherRescheduleBottomSheet.Loading = WeatherRescheduleBottomSheetLoading;

interface RescheduleTodoListProps {
  form: RescheduleForm;
  onClose: () => void;
}

/** 옮길 시각 칸은 후보가 있는 할 일에만 잇는다. 기본 선택(추천 시간)은 Controller의 defaultValue로 처음 그릴 때 한 번 정한다 */
function RescheduleTodoList({ form, onClose }: RescheduleTodoListProps) {
  const { t } = useTranslation('weather');
  const [todoIds, setTodoIds] = useWeatherRescheduleTodoIds();
  const [linkReason] = useWeatherRescheduleReason();
  const todayKey = useTodayKey();
  const { timezone } = useDateFormatContext();
  const now = useMinuteNow();
  const reportOptions = useGetWeatherReportQueryOptions();
  // 리포트의 select가 오늘 할 일을 받아 할 일 조회 뒤에 구독한다. 할 일을 기다리는 동안 리포트도 함께 받기 시작한다
  usePrefetchQuery(reportOptions);
  // 줄이 읽는 시간 표기도 함께 받기 시작해 줄을 그릴 때 다시 기다리지 않는다
  usePrefetchQuery(useGetPreferenceQueryOptions());
  const { data: todoList } = useSuspenseQuery(useGetTodosByDateQueryOptions({ date: todayKey }));
  const todos = todoList.todos.map((todo) =>
    toWeatherBriefingTodo(todo, { date: todayKey, timezone }),
  );
  const { data: reschedule } = useSuspenseQuery({
    ...reportOptions,
    select: WeatherReportSelect.reschedule({
      now,
      todos,
      link: { todoIds, reason: linkReason },
    }),
  });
  // 링크의 이유가 지금 브리핑과 다르면 지금 브리핑의 이유로 문구를 고른다
  const { reason, hazard, todos: affectedTodos } = reschedule;
  const copy = getRescheduleCopyKeys(hazard);

  const keepTodo = (todoId: number) => {
    const remaining = WeatherReschedulePolicy.getTodoIdsWithout(reschedule, todoId);
    if (remaining.length === 0) {
      onClose();
      return;
    }
    setTodoIds(remaining);
  };

  if (affectedTodos.length === 0) {
    return <Result placement="inline" title={t('reschedule.todoNotFound')} />;
  }
  return (
    <VStack className="px-4 pb-2">
      <BottomSheet.Title>{t(copy.title)}</BottomSheet.Title>
      <Spacing size={20} />
      <VStack gap={24}>
        {affectedTodos.map((todo) => {
          const options = todo.rescheduleOptions.filter((option) =>
            filterByUpcomingOption(option, now),
          );
          const [recommended] = options;
          return (
            <VStack key={todo.todoId} gap={12}>
              <RescheduleTodoList.Item todo={todo} reason={reason} />
              {recommended == null ? (
                <Text size="b3" color="muted">
                  {t(copy.noTime)}
                </Text>
              ) : (
                <Controller
                  control={form.control}
                  name={`selections.${toSelectionKey(todo.todoId)}`}
                  defaultValue={recommended.startsAt}
                  render={({ field }) => (
                    <RescheduleTimeInput
                      accessibilityLabel={todo.title}
                      value={field.value}
                      onValueChange={field.onChange}
                      onKeep={() => keepTodo(todo.todoId)}
                      options={options}
                      reason={reason}
                    />
                  )}
                />
              )}
            </VStack>
          );
        })}
      </VStack>
    </VStack>
  );
}

interface RescheduleTodoListItemProps {
  todo: WeatherForecastTodo;
  reason: WeatherRescheduleReason;
}

/** 옮길 할 일과 지금 시각. 왜 옮기는지는 그 시각의 날씨 그림과 숫자 하나로만 말한다 */
function RescheduleTodoListItem({ todo, reason }: RescheduleTodoListItemProps) {
  const { t } = useTranslation('weather');
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const dateFormat = useDateFormatContext();
  const fontScaledSize = useFontScaledSize();
  const unit = useTemperatureUnit();
  const describeForecast = useDescribeForecast(reason);
  const { category, hour } = todo;
  const time = formatHHmmTime(todo.localTime, preference.timeFormat, dateFormat);
  const { condition, value } = match(reason)
    .with('rain', () => ({
      condition: toPrecipitationCondition(hour.precipitationType),
      value: t('details.percentValue', { value: hour.precipitationChance }),
    }))
    .with('heat', () => ({
      condition: 'HOT' as const,
      value: formatTemperature(hour.apparentTemperature, unit),
    }))
    .exhaustive();

  return (
    <HStack
      align="center"
      gap={12}
      accessible
      accessibilityLabel={[todo.title, time, describeForecast(hour)].join(', ')}
    >
      <CategoryIcon icon={TodoCategoryPolicy.getIcon(category)} color={category.color} />
      <VStack flex={1}>
        <Text size="b2" weight="bold">
          {todo.title}
        </Text>
        <HStack align="center" gap={4} wrap="wrap">
          <Text size="b4" color="muted" className="tabular-nums">
            {time}
          </Text>
          <WeatherIcon
            condition={condition}
            isDaylight={hour.isDaylight}
            width={fontScaledSize(FORECAST_ICON_SIZE)}
            height={fontScaledSize(FORECAST_ICON_SIZE)}
          />
          <Text
            size="b4"
            weight="bold"
            color={reason === 'rain' ? 'info' : 'danger'}
            className="tabular-nums"
          >
            {value}
          </Text>
        </HStack>
      </VStack>
    </HStack>
  );
}
RescheduleTodoList.Item = RescheduleTodoListItem;

interface RescheduleTimeInputProps extends Omit<
  ComponentProps<typeof RadioGroup>,
  'value' | 'onValueChange' | 'children'
> {
  value: string;
  onValueChange: (startsAt: string) => void;
  /** 옮기지 않고 이 할 일을 목록에서 뺀다 */
  onKeep: () => void;
  options: WeatherRescheduleOption[];
  reason: WeatherRescheduleReason;
}

/** 옮길 시각 칸. 값은 후보 정시의 ISO 문자열이고, 첫 후보가 추천이라 처음부터 골라져 있다 */
function RescheduleTimeInput({
  value,
  onValueChange,
  onKeep,
  options,
  reason,
  ...props
}: RescheduleTimeInputProps) {
  const { t } = useTranslation('weather');
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const dateFormat = useDateFormatContext();
  const describeForecast = useDescribeForecast(reason);
  const { width } = useAppWindow();
  const isLargeText = useFontScale().fontScale === 'xlarge';
  const columns = isLargeText || width < THREE_SLOT_MIN_WIDTH ? 2 : 3;

  return (
    <RadioGroup value={value} onValueChange={onValueChange} {...props}>
      <Grid columns={columns} gap={8}>
        {options.map((option) => (
          <Grid.Item key={option.startsAt}>
            <RescheduleTimeInput.Item
              value={option.startsAt}
              label={formatClockTime(option.startsAt, preference.timeFormat, dateFormat)}
              description={describeForecast(option)}
            />
          </Grid.Item>
        ))}
        <Grid.Item>
          <PressableFeedback
            accessibilityRole="button"
            accessibilityLabel={t('reschedule.exclude')}
            onPress={onKeep}
            className={TIME_SLOT_CLASS}
          >
            <Text size="b3" weight="semibold" align="center">
              {t('reschedule.keep')}
            </Text>
          </PressableFeedback>
        </Grid.Item>
      </Grid>
    </RadioGroup>
  );
}

interface RescheduleTimeInputItemProps extends Omit<
  ComponentProps<typeof RadioGroup.Item>,
  'children' | 'accessibilityLabel'
> {
  label: string;
  /** 보이지 않고 화면 읽기가 시각에 이어 읽는다 */
  description: string;
}

function RescheduleTimeInputItem({
  label,
  description,
  className,
  ...props
}: RescheduleTimeInputItemProps) {
  const { value: selectedValue } = useRadioGroup();
  const isSelected = selectedValue === props.value;

  return (
    <RadioGroup.Item
      accessibilityLabel={`${label}, ${description}`}
      className={cn(TIME_SLOT_CLASS, isSelected && 'bg-accent-soft', className)}
      {...props}
    >
      <Text
        size="b3"
        weight={isSelected ? 'bold' : 'semibold'}
        color={isSelected ? 'accent' : 'default'}
        align="center"
        className="tabular-nums"
      >
        {label}
      </Text>
    </RadioGroup.Item>
  );
}
RescheduleTimeInput.Item = RescheduleTimeInputItem;

/** 옮기는 까닭에 맞는 날씨 한마디. 숫자만으로는 무엇의 값인지 들리지 않아 화면 읽기에 쓴다 */
function useDescribeForecast(reason: WeatherRescheduleReason) {
  const { t } = useTranslation('weather');
  const unit = useTemperatureUnit();

  return (
    forecast: Pick<WeatherRescheduleOption, 'precipitationChance' | 'apparentTemperature'>,
  ): string =>
    match(reason)
      .with('rain', () => t('reschedule.option', { chance: forecast.precipitationChance }))
      .with('heat', () =>
        t('reschedule.heat.option', {
          temperature: formatTemperature(forecast.apparentTemperature, unit),
        }),
      )
      .exhaustive();
}

interface RescheduleSubmitButtonProps {
  form: RescheduleForm;
  onClose: () => void;
}

function useSubmitQueryOptions() {
  return [
    { ...useGetWeatherReportQueryOptions(), select: WeatherReportSelect.reportBriefing },
    useGetTodosByDateQueryOptions({ date: useTodayKey() }),
  ] as const;
}

/**
 * 버튼은 시트 목록의 오류 경계 밖에 있다. 못 받은 동안은 꺼 두고, 안내와 다시 시도는 목록이 맡는다.
 * 목록이 다시 받기 시작하면 경계째 새로 그려 버튼도 함께 돌아온다
 */
function RescheduleSubmitButton(props: RescheduleSubmitButtonProps) {
  const hasLoadFailed = useQueries({
    queries: useSubmitQueryOptions(),
    combine: (results) => results.some(({ data, isError }) => data == null && isError),
  });
  if (hasLoadFailed) {
    return <RescheduleSubmitButton.Loading />;
  }

  return (
    <QueryErrorBoundary fallback={RescheduleSubmitButton.Loading}>
      <Suspense fallback={<RescheduleSubmitButton.Loading />}>
        <SubmitButton {...props} />
      </Suspense>
    </QueryErrorBoundary>
  );
}

function RescheduleSubmitButtonLoading() {
  const { t } = useTranslation('weather');

  return <Button isDisabled>{t('reschedule.submit', { count: 0 })}</Button>;
}
RescheduleSubmitButton.Loading = RescheduleSubmitButtonLoading;

/** 고른 시각이 아직 남았는지 확인해 옮긴다. 옮긴 결과와 되돌리기는 `useRescheduleTodos`가 알린다 */
function SubmitButton({ form, onClose }: RescheduleSubmitButtonProps) {
  const { t } = useTranslation('weather');
  const toast = useAppToast();
  const rescheduleTodos = useRescheduleTodos();
  const reportUnexpectedError = useReportUnexpectedError('weather');
  // 시트 목록이 같은 조회를 먼저 받아 두어 보통은 바로 읽힌다
  const [{ data: reportBriefing }, { data: todoList }] = useSuspenseQueries({
    queries: useSubmitQueryOptions(),
  });
  const { isSubmitting, isSubmitSuccessful } = useFormState({ control: form.control });
  const todayTodos = todoList.todos;
  // shouldUnregister 폼은 남은 선택이 없으면 selections 자체를 지운다.
  const selections = useWatch({ control: form.control, name: 'selections' }) ?? {};
  // 링크의 id로 다시 거르면 링크가 낡았을 때 버튼만 0개가 되므로 지금 영향받는 할 일의 선택을 그대로 센다
  const affectedTodoIds = reportBriefing == null ? [] : reportBriefing.affectedTodoIds;
  const targetCount = ScheduleChangePolicy.getTargets(
    toScheduleChanges({ selections }, affectedTodoIds),
    todayTodos,
  ).length;

  /** 시트를 연 채 정시를 넘긴 선택을 다음 유효 후보로 바꾼다 */
  const selectNextOption = (todoId: number, now: Instant) => {
    const next =
      reportBriefing == null
        ? null
        : WeatherReportBriefingPolicy.findNextOption(reportBriefing, todoId, now);
    if (next != null) {
      form.setValue(`selections.${toSelectionKey(todoId)}`, next.startsAt);
    }
  };

  // 옮기지 못한 제출은 오류로 남긴다. 그래야 isSubmitSuccessful이 꺼진 채 남아 다시 누를 수 있다. 안내는 이미 했다
  const keepOpen = () => form.setError('root', { type: 'notMoved' });

  const submitReschedule = form.handleSubmit(async (values) => {
    const targets = ScheduleChangePolicy.getTargets(
      toScheduleChanges(values, affectedTodoIds),
      todayTodos,
    );
    const now = getNowInstant();
    const expired = ScheduleChangePolicy.getExpired(targets, now);
    if (expired.length > 0) {
      // 지난 시각으로 옮기지 않고 바뀐 시각을 다시 확인받는다
      for (const { todoId } of expired) {
        selectNextOption(todoId, now);
      }
      toast.warning(t('reschedule.expired'));
      keepOpen();
      return;
    }
    const movedCount = await rescheduleTodos(targets);
    if (movedCount === 0) {
      keepOpen();
      return;
    }
    onClose();
  });
  // 같은 프레임의 두 번째 탭은 isSubmitting이 다음 렌더에야 켜져 여기서 막는다
  const handleMovePress = useSingleTap(() => {
    submitReschedule().catch(reportUnexpectedError);
  });

  return (
    <Button
      isLoading={isSubmitting}
      // 옮기고 닫히는 동안에도 값이 남아 다시 눌리므로 성공한 뒤에는 꺼 둔다
      isDisabled={targetCount === 0 || isSubmitSuccessful}
      onPress={handleMovePress}
    >
      {t('reschedule.submit', { count: targetCount })}
    </Button>
  );
}
