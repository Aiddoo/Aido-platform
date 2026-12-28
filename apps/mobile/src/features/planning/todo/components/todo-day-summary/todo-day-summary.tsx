import { ANIMATION } from '@src/shared/constants/animation';
import type { DateKey } from '@src/shared/date/date-key';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useEffectLevel, type EffectLevel } from '@src/shared/hooks/use-effect-level';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useIsHeaderInSideRail } from '@src/shared/hooks/use-is-header-in-side-rail';
import { useShownHeaderHeight } from '@src/shared/hooks/use-shown-header-height';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { Trans, useTranslation } from '@src/shared/i18n';
import { Box, HStack, Text } from '@src/shared/ui';
import { formatTodoCount } from '@src/shared/utils/number-format';
import { useQuery } from '@tanstack/react-query';
import { clamp } from 'es-toolkit';
import type { ComponentProps } from 'react';
import type { TextStyle } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutUp,
  LayoutAnimationConfig,
  ReduceMotion,
} from 'react-native-reanimated';
import { useReservedRegions } from 'react-native-reserved-regions';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { match, P } from 'ts-pattern';

import type { DailyCompletionSummary } from '../../domains/daily-completion.model';
import { useCalendarView } from '../../hooks/use-calendar-view';
import type { DayCompletion } from '../../hooks/use-day-completion';
import { useDayCompletion } from '../../hooks/use-day-completion';
import { useFeedDateKey, useFeedFriendId } from '../../hooks/use-feed-params';
import { useGetFriendDailyCompletionsQueryOptions } from '../../queries/todo.queries';
import { getSelectedPageMonth } from '../../utils/calendar-grid.view-model';
import {
  getCountFontSize,
  getDaySummaryLayout,
  getFriendSentenceScale,
  getSentenceBox,
  SIDE_RAIL_HEADER_HEIGHT,
} from '../../utils/todo-day-summary.geometry';
import {
  formatTodoDaySummary,
  getTodoDaySummary,
  getYarnProgress,
  type TodoDaySummary as DaySummary,
} from '../../utils/todo-day-summary.view-model';
import { TodoDaySummaryBackground } from './todo-day-summary-background';

/** 주황 위 흰 글자는 이보다 작으면 대비가 모자라, 글자 크기 설정이 작아도 줄이지 않는다 */
const WORD_TYPE = { fontSize: 20, lineHeight: 27 };
const COUNT_LINE_HEIGHT_RATIO = 1.15;
const MAX_SENTENCE_SCALE = 1.15;
const MIN_WORD_SHRINK = 0.6;
/** 네이티브 헤더가 없는 예시에서 문장이 쓰는 높이 */
const EXAMPLE_HEADER_HEIGHT = 48;

interface TodoDaySummaryProps {
  /** 보고 있는 친구의 이름. 내 하루이거나 아직 친구인지 모르면 비운다 */
  friendName?: string | null;
}

/** 네이티브 헤더 아래에 까는 주황 바탕과, 헤더 왼쪽에 놓이는 그날의 남은 할 일. 헤더를 투명하게 둔 화면의 맨 위에 둔다 */
export function TodoDaySummary({ friendName }: TodoDaySummaryProps) {
  const [friendId] = useFeedFriendId();
  const [date] = useFeedDateKey();
  const todayKey = useTodayKey();
  const dateFormat = useDateFormatContext();
  const { width } = useAppWindow();
  const isHeaderInSideRail = useIsHeaderInSideRail();
  const nativeHeaderHeight = useShownHeaderHeight();
  const headerHeight = isHeaderInSideRail ? SIDE_RAIL_HEADER_HEIGHT : nativeHeaderHeight;
  const layout = getDaySummaryLayout(headerHeight);
  const fontScaleRatio = useFontScaleRatio();
  const formatFriendDay = useFormatFriendDay();
  const isFriend = friendId != null;
  const myDay = useDayCompletion(date, { isEnabled: !isFriend });
  const friendDay = useFriendDayCompletion(date, {
    friendId: friendName == null ? undefined : friendId,
  });
  // 친구의 피드에서는 저장된 내 수도 보이지 않는다
  const reading = isFriend ? friendDay : myDay;
  const summary = getTodoDaySummary(reading);
  const label = match({ isFriend, friendName })
    .with({ isFriend: false }, () => formatTodoDaySummary(summary, { date, todayKey, dateFormat }))
    .with({ friendName: P.string }, ({ friendName: name }) => formatFriendDay(summary, name))
    .otherwise(() => null);
  const sentenceBox = getSentenceBox({
    headerHeight,
    insets: useSafeAreaInsets(),
    isHeaderInSideRail,
    reservedRegions: useReservedRegions(),
    width,
    fontScaleRatio,
    isFriend,
  });
  // 헤더 한 줄에 놓여 글자 크기 설정을 조금만 따른다
  const scale = clamp(fontScaleRatio, 1, MAX_SENTENCE_SCALE);

  return (
    <Box style={{ height: layout.height }}>
      <TodoDaySummaryBackground
        layout={layout}
        dayKey={`${friendId ?? 'me'}:${date}`}
        progress={getYarnProgress(reading)}
      />
      {label != null && (
        <HStack
          accessible
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          accessibilityLabel={label}
          align="center"
          className="absolute"
          style={sentenceBox}
        >
          {friendName == null ? (
            <MySentence summary={summary} label={label} scale={scale} />
          ) : (
            <FriendSentence
              summary={summary}
              name={friendName}
              scale={getFriendSentenceScale({ sentenceWidth: sentenceBox.width, scale })}
            />
          )}
        </HStack>
      )}
    </Box>
  );
}

interface TodoDaySummaryExampleProps {
  completion: DailyCompletionSummary;
}

/** 조회와 네이티브 헤더 없이 받은 값만으로 그리는 내 하루. 새 기능 소개의 예시가 쓴다 */
function TodoDaySummaryExample({ completion }: TodoDaySummaryExampleProps) {
  const todayKey = useTodayKey();
  const dateFormat = useDateFormatContext();
  const layout = getDaySummaryLayout(EXAMPLE_HEADER_HEIGHT);
  const reading = { completion, isLoaded: true };
  const summary = getTodoDaySummary(reading);
  const label = formatTodoDaySummary(summary, { date: completion.date, todayKey, dateFormat });

  return (
    <Box style={{ height: layout.height }}>
      <TodoDaySummaryBackground
        layout={layout}
        dayKey={completion.date}
        progress={getYarnProgress(reading)}
      />
      {label != null && (
        <HStack
          align="center"
          className="absolute inset-x-0 top-0 px-4"
          style={{ height: EXAMPLE_HEADER_HEIGHT }}
        >
          <MySentence summary={summary} label={label} scale={1} />
        </HStack>
      )}
    </Box>
  );
}
TodoDaySummary.Example = TodoDaySummaryExample;

/** 친구의 하루를 읽어 주는 한 문장. 모르거나 빈 날에도 누구의 하루인지는 말한다 */
function useFormatFriendDay() {
  const { t } = useTranslation('todo');

  return (summary: DaySummary, name: string): string =>
    match(summary)
      .with({ status: P.union('unknown', 'empty') }, () => t('friendDaySummary.dayLabel', { name }))
      .with({ status: 'complete' }, () => t('friendDaySummary.completeLabel', { name }))
      .with({ status: 'remaining' }, ({ remainingCount }) =>
        t('friendDaySummary.remainingLabel', { name, count: remainingCount }),
      )
      .exhaustive();
}

interface SentenceProps {
  summary: DaySummary;
  scale: number;
}

function MySentence({ summary, label, scale }: SentenceProps & { label: string }) {
  const { t } = useTranslation('todo');

  if (summary.status !== 'remaining') {
    return (
      <SentenceText scale={scale} className="shrink">
        {label}
      </SentenceText>
    );
  }

  return (
    <HStack align="baseline" className="min-w-0 shrink">
      <Trans
        t={t}
        i18nKey="daySummary.remaining"
        count={summary.remainingCount}
        components={{
          lead: <SentenceText scale={scale} className="mr-1.5 shrink" />,
          count: <SentenceCount count={summary.remainingCount} scale={scale} />,
          unit: <SentenceText scale={scale} />,
          tail: <SentenceText scale={scale} className="ml-1.5 shrink" />,
        }}
      />
    </HStack>
  );
}

/** 이름은 스무 자까지 길 수 있다. 이름과 바로 붙는 말을 한 글자로 두고 가운데를 줄여, 줄임표 뒤가 벌어지지 않고 남은 수는 늘 그대로 보인다 */
function FriendSentence({ summary, name, scale }: SentenceProps & { name: string }) {
  const { t } = useTranslation('todo');
  const i18nKey = match(summary.status)
    .with('unknown', 'empty', () => 'friendDaySummary.day' as const)
    .with('complete', () => 'friendDaySummary.complete' as const)
    .with('remaining', () => 'friendDaySummary.remaining' as const)
    .exhaustive();

  return (
    <HStack align="baseline" className="min-w-0 shrink">
      <Trans
        t={t}
        i18nKey={i18nKey}
        components={{
          name: <>{name}</>,
          lead: (
            <SentenceText
              scale={scale}
              adjustsFontSizeToFit={false}
              ellipsizeMode="middle"
              className="mr-1.5 min-w-0 shrink"
            />
          ),
          count: (
            <SentenceCount
              count={summary.status === 'remaining' ? summary.remainingCount : 0}
              scale={scale}
            />
          ),
          unit: <SentenceText scale={scale} />,
          tail: <SentenceText scale={scale} className="ml-1.5" />,
        }}
      />
    </HStack>
  );
}

/** 수와 말의 순서는 언어마다 달라 한 문장 안에서 조각마다 모양만 정한다 */
function SentenceCount({ count, scale }: { count: number; scale: number }) {
  const shownCount = formatTodoCount(count);
  const fontSize = getCountFontSize(shownCount) * scale;

  return (
    <AnimatedCount
      value={shownCount}
      style={{ fontSize, lineHeight: fontSize * COUNT_LINE_HEIGHT_RATIO }}
    />
  );
}

function SentenceText({ scale, ...props }: ComponentProps<typeof Text> & { scale: number }) {
  return (
    <Text
      color="onSky"
      weight="bold"
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={MIN_WORD_SHRINK}
      style={{ fontSize: WORD_TYPE.fontSize * scale, lineHeight: WORD_TYPE.lineHeight * scale }}
      {...props}
    />
  );
}

interface UseFriendDayCompletionOptions {
  /** 친구임을 확인한 사람. 확인하기 전에는 비워 묻지 않는다 */
  friendId: string | undefined;
}

/** 친구의 그날 완료 기록. 친구 달력이 받는 달과 같은 키라 요청이 늘지 않는다 */
function useFriendDayCompletion(
  date: DateKey,
  { friendId }: UseFriendDayCompletionOptions,
): DayCompletion {
  const [view] = useCalendarView();
  const { data: completions } = useQuery({
    ...useGetFriendDailyCompletionsQueryOptions({
      friendUserId: friendId ?? '',
      month: getSelectedPageMonth(view === 'year' ? 'month' : view, date),
      range: { startDate: date, endDate: date },
    }),
    enabled: friendId != null,
  });

  return { completion: completions?.[date] ?? null, isLoaded: completions != null };
}

/** 굴러가거나, 겹쳐 바뀌거나, 바로 바뀐다 */
const CHANGING = {
  full: {
    entering: FadeInDown.duration(ANIMATION.durationMs.slow).reduceMotion(ReduceMotion.System),
    exiting: FadeOutUp.duration(ANIMATION.durationMs.slow).reduceMotion(ReduceMotion.System),
  },
  light: {
    entering: FadeIn.duration(ANIMATION.durationMs.fast).reduceMotion(ReduceMotion.System),
    exiting: FadeOut.duration(ANIMATION.durationMs.fast).reduceMotion(ReduceMotion.System),
  },
  still: { entering: undefined, exiting: undefined },
} as const satisfies Record<EffectLevel, object>;

interface AnimatedCountProps {
  /** 보이는 수. 상한을 넘으면 "999+"처럼 줄여 적은 말이다 */
  value: string;
  style: Pick<TextStyle, 'fontSize' | 'lineHeight'>;
}

/** 주황 머리 위의 큰 수. 처음에는 그대로 보이고 바뀔 때만 움직인다 */
function AnimatedCount({ value, style }: AnimatedCountProps) {
  const effectLevel = useEffectLevel();

  return (
    <LayoutAnimationConfig skipEntering>
      <Box className="overflow-hidden">
        <Animated.View key={value} {...CHANGING[effectLevel]}>
          <Text
            color="onSky"
            weight="bold"
            numberOfLines={1}
            className="tabular-nums"
            style={style}
          >
            {value}
          </Text>
        </Animated.View>
      </Box>
    </LayoutAnimationConfig>
  );
}
