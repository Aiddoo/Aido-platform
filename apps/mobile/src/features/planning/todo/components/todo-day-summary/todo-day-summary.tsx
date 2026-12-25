import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { Trans, useTranslation } from '@src/shared/i18n';
import { Box, HStack, Text } from '@src/shared/ui';
import { formatCappedCount } from '@src/shared/utils/number-format';
import { clamp } from 'es-toolkit';
import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ComponentProps } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDayCompletion } from '../../hooks/use-day-completion';
import { useFeedDateKey, useFeedFriendId } from '../../hooks/use-feed-params';
import {
  getCountFontSize,
  getDaySummaryLayout,
  getToolsWidth,
} from '../../utils/todo-day-summary.geometry';
import {
  formatTodoDaySummary,
  getTodoDaySummary,
  getYarnProgress,
} from '../../utils/todo-day-summary.view-model';
import { AnimatedCount } from './animated-count';
import { TodoDaySummaryBackground } from './todo-day-summary-background';

const MAX_SHOWN_COUNT = 999;
/** 주황 위 흰 글자는 이보다 작으면 대비가 모자라, 글자 크기 설정이 작아도 줄이지 않는다 */
const WORD_TYPE = { fontSize: 21, lineHeight: 28 };
const COUNT_LINE_HEIGHT_RATIO = 1.15;
const MAX_SENTENCE_SCALE = 1.15;
const MIN_WORD_SHRINK = 0.6;
const START_PADDING = 16;

/** 네이티브 헤더 아래에 까는 주황 바탕과, 헤더 왼쪽에 놓이는 그날의 남은 할 일. 헤더를 투명하게 둔 화면의 맨 위에 둔다 */
export function TodoDaySummary() {
  const [friendId] = useFeedFriendId();
  const [date] = useFeedDateKey();
  const todayKey = useTodayKey();
  const dateFormat = useDateFormatContext();
  const { width } = useAppWindow();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const fontScaleRatio = useFontScaleRatio();
  const isMine = friendId == null;
  const { completion, isLoaded } = useDayCompletion(date, { isEnabled: isMine });
  // 친구의 피드에서는 저장된 내 수도 보이지 않는다
  const reading = { completion, isLoaded: isMine && isLoaded };
  const summary = getTodoDaySummary(reading);
  const label = formatTodoDaySummary(summary, { date, todayKey, dateFormat });

  return (
    <Box style={{ height: getDaySummaryLayout(headerHeight).height }}>
      <TodoDaySummaryBackground
        headerHeight={headerHeight}
        date={date}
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
          style={{
            top: insets.top,
            height: headerHeight - insets.top,
            left: insets.left + START_PADDING,
            right: insets.right + getToolsWidth({ width, fontScaleRatio }),
          }}
        >
          {summary.status === 'remaining' ? (
            <RemainingSentence count={summary.remainingCount} />
          ) : (
            <SentenceText className="shrink">{label}</SentenceText>
          )}
        </HStack>
      )}
    </Box>
  );
}

/** 수와 말의 순서는 언어마다 달라 한 문장 안에서 조각마다 모양만 정한다 */
function RemainingSentence({ count }: { count: number }) {
  const { t } = useTranslation('todo');
  const scale = useSentenceScale();
  const shownCount = formatCappedCount(count, MAX_SHOWN_COUNT);
  const fontSize = getCountFontSize(shownCount) * scale;

  return (
    <HStack align="baseline" className="min-w-0 shrink">
      <Trans
        t={t}
        i18nKey="daySummary.remaining"
        count={count}
        components={{
          lead: <SentenceText className="mr-1.5 shrink" />,
          count: (
            <AnimatedCount
              value={shownCount}
              style={{ fontSize, lineHeight: fontSize * COUNT_LINE_HEIGHT_RATIO }}
            />
          ),
          unit: <SentenceText />,
          tail: <SentenceText className="ml-1.5 shrink" />,
        }}
      />
    </HStack>
  );
}

function SentenceText(props: ComponentProps<typeof Text>) {
  const scale = useSentenceScale();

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

/** 헤더 한 줄에 놓여 글자 크기 설정을 조금만 따른다 */
function useSentenceScale(): number {
  return clamp(useFontScaleRatio(), 1, MAX_SENTENCE_SCALE);
}
