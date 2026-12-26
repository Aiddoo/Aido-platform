import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useMyMascotCoat } from '@src/features/identity/user/hooks/use-my-mascot-coat';
import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import { useToggleTodoWithReviewMutationOptions } from '@src/features/planning/todo/hooks/use-toggle-todo-with-review-mutation-options';
import { useGetTodosByDateQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { useTrack, useTrackView } from '@src/shared/analytics';
import {
  formatClockTime,
  formatHHmmTime,
  formatInstantHour,
} from '@src/shared/date/format/date-format';
import { toHHmm } from '@src/shared/date/zoned';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  H4,
  HStack,
  IconButton,
  Mascot,
  MoreIcon,
  type QueryErrorFallbackProps,
  Result,
  Spacing,
  Text,
  TextButton,
  TextSkeleton,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation, useQuery, useSuspenseQueries, useSuspenseQuery } from '@tanstack/react-query';
import { mapValues } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { Separator } from 'heroui-native';
import { Fragment, type ReactNode, useState } from 'react';
import { match } from 'ts-pattern';

import { toWeatherBriefingTodo } from '../apis/weather-briefing.mapper';
import {
  HEAT_TEXT_CLASS,
  PRECIPITATION_CHANCE_TEXT_CLASS,
} from '../constants/weather-colors.constants';
import { useTemperatureUnit } from '../hooks/use-temperature-unit';
import { useWeatherOpenKey } from '../hooks/use-weather-entry-params';
import { useGetWeatherReportQueryOptions, WeatherReportSelect } from '../queries/weather.queries';
import { toWeatherRescheduleHref } from '../schemas/weather-reschedule-params.schema';
import { toWeatherBriefingKind, type WeatherBriefingKind } from '../utils/weather-analytics';
import {
  type BriefingAction,
  type BriefingCopy,
  type BriefingRow,
  type BriefingView,
  getBriefingView,
} from '../utils/weather-briefing.view-model';
import { formatTemperature } from '../utils/weather-temperature.view-model';
import { SkyButton } from './sky-button';
import { WeatherCard } from './weather-card';
import { WeatherIcon } from './weather-icon';

const FORECAST_ICON_SIZE = 24;
const MORE_ICON_SIZE = 20;
/** 처음에 보이는 할 일 수. 나머지는 "더 보기"가 옮기기 시트나 그 자리에서 보인다 */
const VISIBLE_TODO_LIMIT = 3;

type RescheduleAction = Extract<BriefingAction, { kind: 'reschedule' }>;
type SuggestTodoAction = Extract<BriefingAction, { kind: 'suggestTodo' }>;

/** 리포트 실패는 리포트 경계 한 곳에서만 보이도록 던지지 않는 useQuery로 구독하고, 이 경계는 할 일 실패만 맡는다 */
export function WeatherBriefing() {
  const { t } = useTranslation('weather');
  const todayKey = useTodayKey();
  const now = useMinuteNow();
  const dateFormat = useDateFormatContext();
  const { timezone: deviceTimezone } = dateFormat;
  const unit = useTemperatureUnit();
  const [{ data: todoList }, { data: preference }] = useSuspenseQueries({
    queries: [useGetTodosByDateQueryOptions({ date: todayKey }), useGetPreferenceQueryOptions()],
  });
  const todos = todoList.todos.map((todo) =>
    toWeatherBriefingTodo(todo, { date: todayKey, timezone: deviceTimezone }),
  );
  // select가 오늘 할 일과 지금 시각으로 브리핑을 고르므로 할 일 조회 뒤에 구독한다
  const { data: weather } = useQuery({
    ...useGetWeatherReportQueryOptions(),
    select: WeatherReportSelect.briefing({ now, deviceTimezone, todos }),
  });

  if (weather == null) {
    return <WeatherBriefing.Loading />;
  }
  const { briefing } = weather;
  if (briefing == null) {
    return <WeatherBriefing.Empty />;
  }

  const { timeFormat } = preference;
  const view = getBriefingView(briefing, {
    now,
    formatClock: (date) => formatClockTime(date, timeFormat, dateFormat),
    formatHour: (date) => formatInstantHour(date, timeFormat, dateFormat),
    formatTemperature: (celsius) => formatTemperature(celsius, unit),
    formatChance: (percent) => t('details.percentValue', { value: percent }),
  });

  return <WeatherBriefing.Contents view={view} kind={toWeatherBriefingKind(briefing.kind)} />;
}

interface WeatherBriefingContentsProps {
  view: BriefingView;
  /** 이 열기에서 처음 보인 브리핑의 종류(분석 값) */
  kind: WeatherBriefingKind;
}

/** 브리핑이 있을 때만 그린다. 무엇을 알릴지는 서버 머리글과 view-model이 정하고 여기서는 제목, 할 일, 버튼 하나만 그린다 */
function WeatherBriefingContents({ view, kind }: WeatherBriefingContentsProps) {
  const { t } = useTranslation('weather');
  const translate = useTranslateBriefingCopy();
  const [openKey] = useWeatherOpenKey();
  const [isExpanded, setIsExpanded] = useState(false);
  const openReschedule = useOpenReschedule();
  const visibleRows = isExpanded ? view.rows : view.rows.slice(0, VISIBLE_TODO_LIMIT);
  const hiddenCount = view.rows.length - visibleRows.length;
  const { action } = view;
  const headline = translate(view.headline);

  // 분 단위 갱신·할 일 변경으로 종류가 바뀌어도 이 열기에서는 처음 보인 브리핑만 센다
  useTrackView('weather_briefing_shown', { key: openKey, params: { kind } });

  // 옮길 할 일의 나머지는 옮기기 시트에서 함께 고르고, 옮길 것이 없으면 그 자리에서 편다
  const showHiddenTodos = () => {
    if (action?.kind === 'reschedule') {
      openReschedule(action);
      return;
    }
    setIsExpanded(true);
  };

  return (
    <WeatherCard className="gap-0 p-4">
      <BriefingHeadline>
        <H4 color="onSky" accessibilityLabel={t('briefing.headingLabel', { headline })}>
          {headline}
        </H4>
        {view.body != null && (
          <WordWrapText size="b3" className="text-on-sky/80">
            {translate(view.body)}
          </WordWrapText>
        )}
      </BriefingHeadline>

      {visibleRows.length > 0 && (
        <VStack className="mt-3">
          {visibleRows.map((row) => (
            <Fragment key={row.todo.todoId}>
              <Separator thickness={0.5} className="bg-on-sky/[0.18]" />
              <WeatherBriefing.Item row={row} />
            </Fragment>
          ))}
        </VStack>
      )}
      {hiddenCount > 0 && (
        <TextButton tone="onSky" className="min-h-11 self-center" onPress={showHiddenTodos}>
          {t('briefing.more', { count: hiddenCount })}
        </TextButton>
      )}

      {action != null && (
        <>
          <Spacing size={12} />
          {match(action)
            .with({ kind: 'reschedule' }, (reschedule) => (
              <SkyButton onPress={() => openReschedule(reschedule)}>
                {translate(reschedule.label)}
              </SkyButton>
            ))
            .with({ kind: 'suggestTodo' }, (suggestTodo) => (
              <SuggestTodoButton action={suggestTodo} />
            ))
            .exhaustive()}
        </>
      )}
    </WeatherCard>
  );
}
WeatherBriefing.Contents = WeatherBriefingContents;

/** 할 일 시각은 어디서든 그 시각이라 벽시계 그대로 보인다. 서머타임 시작일 02:30도 02:30이다 */
function WeatherBriefingItem({ row }: { row: BriefingRow }) {
  const { t } = useTranslation(['todo', 'weather']);
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const fontScaledSize = useFontScaledSize();
  const translate = useTranslateBriefingCopy();
  const dateFormat = useDateFormatContext();
  const todayKey = useTodayKey();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const toggleTodo = useMutation(useToggleTodoWithReviewMutationOptions());
  // 가장 큰 글자에서는 제목 옆에 날씨 자리가 남지 않아 제목 아래에 둔다
  const isForecastBelow = useFontScale().fontScale === 'xlarge';
  const { todo, value } = row;
  const time = formatHHmmTime(todo.localTime, preference.timeFormat, dateFormat);
  const advice = translate(row.advice);
  const openActions = () =>
    push({ pathname: '/todo/[todoId]/actions', params: { todoId: todo.todoId, date: todayKey } });

  const forecast = (
    <HStack gap={4} align="center">
      <WeatherIcon
        condition={row.condition}
        isDaylight={todo.hour.isDaylight}
        width={fontScaledSize(FORECAST_ICON_SIZE)}
        height={fontScaledSize(FORECAST_ICON_SIZE)}
      />
      <Text
        size="b3"
        weight="bold"
        className={cn(
          'tabular-nums',
          match(row.hazard)
            .with('wet', () => PRECIPITATION_CHANCE_TEXT_CLASS)
            .with('heat', () => HEAT_TEXT_CLASS)
            .with(null, () => 'text-on-sky')
            .exhaustive(),
        )}
      >
        {value}
      </Text>
    </HStack>
  );

  return (
    <TodoRow
      accessibilityLabel={t('weather:briefing.itemLabel', {
        title: todo.title,
        time,
        advice,
        value,
      })}
      accessibilityHint={t('todo:actions.more')}
      onPress={openActions}
      className="py-1"
      left={
        <TodoRow.Checkbox
          tone="onSky"
          accessibilityLabel={todo.title}
          color={todo.category.color}
          isSelected={todo.completed}
          isDisabled={toggleTodo.isPending}
          onSelectedChange={() =>
            toggleTodo.mutate({
              todoId: todo.todoId,
              body: { completed: !todo.completed },
              date: todayKey,
            })
          }
        />
      }
      contents={
        <>
          <TodoRow.Label
            isCompleted={todo.completed}
            className={cn('text-on-sky', todo.completed && 'text-on-sky/60')}
          >
            {todo.title}
          </TodoRow.Label>
          <Text size="b4" className="text-on-sky/75 tabular-nums">
            {row.isAdviceShown ? `${time} · ${advice}` : time}
          </Text>
          {todo.subTodoProgress != null && (
            <TodoRow.Progress
              tone="onSky"
              value={todo.subTodoProgress.completed}
              total={todo.subTodoProgress.total}
              color={todo.category.color}
            />
          )}
          {isForecastBelow && forecast}
        </>
      }
      right={
        <HStack align="center">
          {!isForecastBelow && forecast}
          <IconButton
            accessibilityLabel={t('todo:actions.more')}
            icon={
              <MoreIcon
                width={fontScaledSize(MORE_ICON_SIZE)}
                height={fontScaledSize(MORE_ICON_SIZE)}
                colorClassName="text-on-sky/60"
              />
            }
            onPress={openActions}
          />
        </HStack>
      }
    />
  );
}
WeatherBriefing.Item = WeatherBriefingItem;

/** 받은 뒤와 같은 카드와 제목 자리를 잡는다. 할 일이 몇 개인지는 받아야 안다 */
function WeatherBriefingLoading() {
  return (
    <WeatherCard className="gap-0 p-4">
      <BriefingHeadline>
        <TextSkeleton size="t3" className="w-40 opacity-40" />
      </BriefingHeadline>
    </WeatherCard>
  );
}
WeatherBriefing.Loading = WeatherBriefingLoading;

/** 오늘 할 일을 받지 못해도 날씨는 그대로 보이도록 브리핑 자리에서만 다시 시도를 안내한다. */
function WeatherBriefingError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['weather', 'common']);

  return (
    <WeatherCard>
      <Result
        placement="inline"
        tone="onSky"
        title={t('weather:briefing.loadFailed')}
        button={
          <SkyButton size="md" testID="query-error-retry" onPress={reset}>
            {t('common:actions.retry')}
          </SkyButton>
        }
      />
    </WeatherCard>
  );
}
WeatherBriefing.Error = WeatherBriefingError;

/** 오래된 데이터이거나 위치 벽시계가 기기와 다르거나 서버가 영향받는 할 일을 판단하지 못했으면 할 일과 날씨를 겹쳐 안내하지 않는다. */
function WeatherBriefingEmpty() {
  return null;
}
WeatherBriefing.Empty = WeatherBriefingEmpty;

/** 카드의 첫머리. 회원이 고른 고양이가 글 오른쪽에 앉고, 불러오는 동안에도 자리를 지킨다 */
function BriefingHeadline({ children }: { children: ReactNode }) {
  const coat = useMyMascotCoat();

  return (
    <HStack gap={12} align="center">
      <VStack flex={1} gap={4}>
        {children}
      </VStack>
      <Mascot pose="holding" coat={coat} className="h-16" />
    </HStack>
  );
}

/** 제안만 한다. 저장은 사용자가 고친 뒤 할 일 추가 시트가 한다 */
function SuggestTodoButton({ action }: { action: SuggestTodoAction }) {
  const translate = useTranslateBriefingCopy();
  const todayKey = useTodayKey();
  const { timezone } = useDateFormatContext();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const { trackEvent } = useTrack();

  const openTodoCreate = () => {
    trackEvent('weather_todo_suggestion_opened', { reason: action.reason });
    push({
      pathname: '/todo/new',
      params: {
        date: todayKey,
        title: translate(action.title),
        time: action.scheduledAt == null ? undefined : toHHmm(action.scheduledAt, timezone),
      },
    });
  };

  return <SkyButton onPress={openTodoCreate}>{translate(action.label)}</SkyButton>;
}

function useOpenReschedule() {
  const { trackEvent } = useTrack();
  const router = useRouter();
  const push = useNavigationTap(router.push);

  return (action: RescheduleAction) => {
    trackEvent('weather_reschedule_opened', {
      todo_count: action.todoIds.length,
      reason: action.reason,
    });
    push(toWeatherRescheduleHref({ todoIds: action.todoIds, reason: action.reason }));
  };
}

function useTranslateBriefingCopy() {
  const { t } = useTranslation('weather');
  const translate = (copy: BriefingCopy): string => {
    const values = mapValues(copy.values ?? {}, (value) =>
      typeof value === 'object' ? translate(value) : value,
    );
    return t(copy.key, values);
  };
  return translate;
}
