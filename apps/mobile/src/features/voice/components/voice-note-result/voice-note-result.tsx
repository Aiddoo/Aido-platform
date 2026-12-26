import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { useMyPendingCoachmark } from '@src/features/device/coachmark/hooks/use-my-pending-coachmark';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useTrack } from '@src/shared/analytics';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useView } from '@src/shared/hooks/use-view';
import { useWindowSizeClass } from '@src/shared/hooks/use-window-size-class';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  FlagIcon,
  HStack,
  PlayIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  READABLE_CONTENT_MAX_WIDTH,
  ScrollFade,
  Text,
  TextSkeleton,
  ViewTabs,
  VStack,
  WordWrapText,
  TabLabel,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { noop, range } from 'es-toolkit';
import { Stack } from 'expo-router';
import { PressableFeedback, Skeleton, Tabs } from 'heroui-native';
import {
  type ComponentProps,
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ScrollView } from 'react-native';
import { match } from 'ts-pattern';

import type { VoiceNoteKeyPoint } from '../../domains/voice-note-digest.model';
import { VoiceNotePolicy } from '../../domains/voice-note.model';
import { useCurrentVoiceNote } from '../../hooks/use-current-voice-note';
import { useCurrentVoiceNotePlayer } from '../../hooks/use-current-voice-note-player';
import { useVoiceNotePlayback } from '../../hooks/use-voice-note-playback';
import type { VoiceNotePlayer } from '../../hooks/use-voice-note-player';
import { type VoiceNoteTab, voiceNoteTabSchema } from '../../schemas/voice-note-params.schema';
import { formatMediaTime } from '../../utils/media-time.view-model';
import { getDurationBucket } from '../../utils/voice-analytics';
import { SentenceCaptionList } from '../sentence-caption-list';
import { VoiceNoteTitle } from '../voice-note-title';
import { VoiceNoteToolbar } from '../voice-note-toolbar';
import { VoiceNotePlayerBar } from './voice-note-player-bar';

const LOADING_SUMMARY_LINE_COUNT = 3;
/** 위로 뜨는 시간 칩 안내의 높이. 이만큼 비워 요약과 "핵심 포인트" 제목을 가리지 않는다 */
const KEY_POINT_HINT_HEIGHT = 116;

interface VoiceNoteResultProps {
  /** 할 일 카드 칸. 좁은 화면은 할 일 탭에, 넓은 화면은 오른쪽 칸에 둔다. 조회 경계는 화면이 감싸 넘긴다 */
  planTodos: ReactNode;
}

export function VoiceNoteResult({ planTodos }: VoiceNoteResultProps) {
  const [tab, setTab] = useView('tab', voiceNoteTabSchema);
  const accountId = useSuspenseMyAccountId();
  const isCompact = useWindowSizeClass() === 'compact';
  const { player, sound } = useCurrentVoiceNotePlayer(accountId);
  const canPlay = sound === 'playable';
  const selectedTab = !isCompact && tab === 'todos' ? 'summary' : tab;

  return (
    <VStack flex={1} gap={12}>
      <Stack.Screen options={{ title: '' }} />
      <VoiceNoteToolbar />
      <VoiceNoteTitle />
      <VoiceNotePlayerBar player={player} sound={sound} />
      <HStack flex={1} gap={20}>
        <VStack flex={1} gap={12}>
          <VoiceNoteResult.TabList value={selectedTab} onValueChange={setTab} />
          <Box flex={1}>
            {match(selectedTab)
              .with('summary', () => (
                <VoiceNoteResult.Summary>
                  <VoiceNoteResult.KeyPoints player={player} canPlay={canPlay} />
                </VoiceNoteResult.Summary>
              ))
              .with('todos', () => planTodos)
              .with('transcript', () => (
                <VoiceNoteResult.Transcript player={player} canPlay={canPlay} />
              ))
              .exhaustive()}
          </Box>
        </VStack>
        {!isCompact && (
          <Box flex={1} style={{ maxWidth: READABLE_CONTENT_MAX_WIDTH }}>
            {planTodos}
          </Box>
        )}
      </HStack>
    </VStack>
  );
}

interface VoiceNoteResultTabListProps extends Omit<
  ComponentProps<typeof Tabs>,
  'value' | 'onValueChange' | 'children'
> {
  value: VoiceNoteTab;
  onValueChange: (tab: VoiceNoteTab) => void;
}

function VoiceNoteResultTabList({
  value,
  onValueChange,
  ...tabsProps
}: VoiceNoteResultTabListProps) {
  const { t } = useTranslation('voiceNote');
  const accountId = useSuspenseMyAccountId();
  const note = useCurrentVoiceNote(accountId);
  const isCompact = useWindowSizeClass() === 'compact';
  const todoCount = VoiceNotePolicy.findTodoCount(note);

  return (
    <ViewTabs
      {...tabsProps}
      schema={voiceNoteTabSchema}
      value={value}
      onValueChange={onValueChange}
    >
      <Tabs.List>
        <Tabs.Indicator />
        <Tabs.Trigger value="summary" testID="voice-note-tab-summary">
          <TabLabel numberOfLines={1}>{t('result.tabs.summary')}</TabLabel>
        </Tabs.Trigger>
        {isCompact && (
          <Tabs.Trigger value="todos" testID="voice-note-tab-todos">
            <TabLabel numberOfLines={1}>
              {todoCount == null
                ? t('result.tabs.todosUncounted')
                : t('result.tabs.todos', { amount: todoCount })}
            </TabLabel>
          </Tabs.Trigger>
        )}
        <Tabs.Trigger value="transcript" testID="voice-note-tab-transcript">
          <TabLabel numberOfLines={1}>{t('result.tabs.transcript')}</TabLabel>
        </Tabs.Trigger>
      </Tabs.List>
    </ViewTabs>
  );
}
VoiceNoteResult.TabList = VoiceNoteResultTabList;

interface VoiceNoteResultPlaybackProps {
  player: VoiceNotePlayer;
  canPlay: boolean;
}

function VoiceNoteResultSummary({ children }: PropsWithChildren) {
  const { t } = useTranslation('voiceNote');
  const accountId = useSuspenseMyAccountId();
  const note = useCurrentVoiceNote(accountId);
  const isCompact = useWindowSizeClass() === 'compact';

  return (
    <ScrollFade surface="screen" className="flex-1">
      <ScrollView contentContainerClassName="gap-4 pb-6" showsVerticalScrollIndicator={false}>
        <Box className="rounded-3xl bg-surface p-4">
          <WordWrapText size="b2">{note.digest?.summary ?? ''}</WordWrapText>
        </Box>
        {/* 넓은 화면은 할 일 칸이 늘 보여 거기서 알린다 */}
        {isCompact && VoiceNotePolicy.hasEmptyPlan(note) && (
          <Text size="b4" color="muted" testID="voice-note-no-todos">
            {t('result.noTodos')}
          </Text>
        )}
        {(note.digest?.keyPoints.length ?? 0) > 0 && (
          <VStack gap={8}>
            <Text size="b4" weight="semibold" color="muted">
              {t('keyPoints.title')}
            </Text>
            {children}
          </VStack>
        )}
      </ScrollView>
    </ScrollFade>
  );
}
VoiceNoteResult.Summary = VoiceNoteResultSummary;

function VoiceNoteResultKeyPoints({ player, canPlay }: VoiceNoteResultPlaybackProps) {
  const { trackEvent } = useTrack();
  const accountId = useSuspenseMyAccountId();
  const note = useCurrentVoiceNote(accountId);
  const activeKeyPointId = useVoiceNotePlayback(player, ({ isPlaying, positionMs }) =>
    isPlaying ? VoiceNotePolicy.findKeyPointAt(note, positionMs)?.id : undefined,
  );

  const keyPoints = note.digest?.keyPoints ?? [];
  // 들을 녹음이 없으면 안내가 사실이 아니라 띄우지 않고 소비하지도 않는다
  const coachmarkKeyPoint = canPlay ? keyPoints.find(({ startMs }) => startMs != null) : undefined;

  const playFrom = (startMs: number) => {
    trackEvent('voice_note_key_point_played', { position_bucket: getDurationBucket(startMs) });
    // 위치 이동 실패는 플레이어가 로그로 남긴다
    player.playFrom(startMs).catch(noop);
  };

  return (
    <VStack gap={8}>
      {coachmarkKeyPoint != null && <KeyPointHintSpace />}
      {keyPoints.map((keyPoint, index) => {
        const { id, startMs } = keyPoint;
        const time = startMs != null && (
          <KeyPointTime
            startMs={startMs}
            isRepeated={hasSameTime(keyPoint, keyPoints[index - 1])}
          />
        );

        return (
          <KeyPointItem
            key={id}
            keyPoint={keyPoint}
            isSelected={id === activeKeyPointId}
            onPress={canPlay && startMs != null ? () => playFrom(startMs) : undefined}
          >
            {time !== false && id === coachmarkKeyPoint?.id ? (
              <KeyPointTimeCoachmark>{time}</KeyPointTimeCoachmark>
            ) : (
              time
            )}
          </KeyPointItem>
        );
      })}
    </VStack>
  );
}
VoiceNoteResult.KeyPoints = VoiceNoteResultKeyPoints;

function VoiceNoteResultTranscript({ player, canPlay }: VoiceNoteResultPlaybackProps) {
  const accountId = useSuspenseMyAccountId();
  const note = useCurrentVoiceNote(accountId);
  const activeSentenceIndex = useVoiceNotePlayback(player, ({ isPlaying, positionMs }) =>
    isPlaying ? VoiceNotePolicy.getSentenceIndexAt(note, positionMs) : undefined,
  );

  return (
    <SentenceCaptionList
      sentences={note.sentences}
      activeSentenceIndex={activeSentenceIndex}
      // 위치 이동 실패는 플레이어가 로그로 남긴다
      onSentencePress={canPlay ? ({ startMs }) => player.playFrom(startMs).catch(noop) : undefined}
      className="min-h-24 flex-1"
    />
  );
}
VoiceNoteResult.Transcript = VoiceNoteResultTranscript;

/** 결과와 같은 자리(제목·재생 줄·탭·요약, 넓은 화면은 할 일 칸)를 잡는다 */
function VoiceNoteResultLoading({ planTodos }: Pick<VoiceNoteResultProps, 'planTodos'>) {
  const isCompact = useWindowSizeClass() === 'compact';

  return (
    <VStack flex={1} gap={12} testID="voice-note-screen-loading">
      <VStack gap={4}>
        <TextSkeleton size="t2" className="w-2/3" />
        <TextSkeleton size="b4" className="w-1/2" />
      </VStack>
      <HStack className="items-center rounded-3xl bg-surface px-4 py-3">
        <Skeleton className="size-11 rounded-full" />
      </HStack>
      <HStack gap={20} flex={1}>
        <VStack flex={1} gap={12}>
          <Tabs value="summary" onValueChange={noop} accessibilityState={{ busy: true }}>
            <Tabs.List>
              <Tabs.Indicator />
              <Tabs.Trigger value="summary">
                <TextSkeleton size="b3" className="w-10" />
              </Tabs.Trigger>
              {isCompact && (
                <Tabs.Trigger value="todos">
                  <TextSkeleton size="b3" className="w-14" />
                </Tabs.Trigger>
              )}
              <Tabs.Trigger value="transcript">
                <TextSkeleton size="b3" className="w-10" />
              </Tabs.Trigger>
            </Tabs.List>
          </Tabs>
          <VStack gap={4} className="rounded-3xl bg-surface p-4">
            {range(LOADING_SUMMARY_LINE_COUNT).map((index) => (
              <TextSkeleton key={index} size="b2" className="w-full" />
            ))}
          </VStack>
        </VStack>
        {!isCompact && (
          <Box flex={1} style={{ maxWidth: READABLE_CONTENT_MAX_WIDTH }}>
            {planTodos}
          </Box>
        )}
      </HStack>
    </VStack>
  );
}
VoiceNoteResult.Loading = VoiceNoteResultLoading;

function VoiceNoteResultError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback reset={reset} />;
}
VoiceNoteResult.Error = VoiceNoteResultError;

interface KeyPointItemProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'accessibilityLabel'
> {
  keyPoint: VoiceNoteKeyPoint;
  /** 지금 들리는 핵심 */
  isSelected: boolean;
  /** 핵심 앞에 서는 시각. 안내 말풍선이 칩만 감쌀 수 있게 밖에서 넣는다 */
  children: ReactNode;
}

/** 핵심 한 줄. `onPress`가 있으면 누르는 버튼이 된다 */
function KeyPointItem({
  keyPoint,
  isSelected,
  onPress,
  className,
  children,
  ...pressableProps
}: KeyPointItemProps) {
  const { t } = useTranslation('voiceNote');
  const fontScaledSize = useFontScaledSize();
  const pressProps =
    onPress == null || keyPoint.startMs == null
      ? { isDisabled: true }
      : {
          accessibilityRole: 'button' as const,
          accessibilityLabel: t('keyPoints.playFrom', { time: formatMediaTime(keyPoint.startMs) }),
          onPress,
        };

  return (
    <PressableFeedback
      accessibilityState={{ selected: isSelected }}
      className={cn('rounded-3xl bg-surface p-4', isSelected && 'bg-accent-soft', className)}
      {...pressProps}
      {...pressableProps}
    >
      <HStack gap={12} className="items-start">
        {children}
        <WordWrapText size="b3" className="flex-1">
          {keyPoint.text}
        </WordWrapText>
        {keyPoint.isBookmarked && (
          <FlagIcon
            colorClassName="text-accent-soft-foreground"
            width={fontScaledSize(16)}
            height={fontScaledSize(16)}
            accessibilityLabel={t('keyPoints.marked')}
          />
        )}
      </HStack>
    </PressableFeedback>
  );
}

interface KeyPointTimeProps {
  startMs: number;
  /** 바로 위 핵심과 같은 시각이다. 칩을 숨기되 글자 시작선이 맞게 자리는 남긴다 */
  isRepeated: boolean;
}

function KeyPointTime({ startMs, isRepeated }: KeyPointTimeProps) {
  return (
    <Text
      size="e1"
      weight="bold"
      color="accent"
      accessibilityElementsHidden={isRepeated}
      importantForAccessibility={isRepeated ? 'no-hide-descendants' : 'auto'}
      className={cn(
        'rounded-full bg-accent-soft px-2 py-1 tabular-nums',
        isRepeated && 'opacity-0',
      )}
    >
      {formatMediaTime(startMs)}
    </Text>
  );
}

function KeyPointHintSpace() {
  const fontScaledSize = useFontScaledSize();
  const [isHintPending] = useMyPendingCoachmark('voice-key-point');

  return isHintPending && <Box style={{ height: fontScaledSize(KEY_POINT_HINT_HEIGHT) }} />;
}

/** 칩이 터치를 받으면 포인트 재생이 막혀 안내는 자리만 재고 터치는 행으로 넘긴다 */
function KeyPointTimeCoachmark({ children }: { children: ReactElement }) {
  const { t } = useTranslation('voiceNote');

  return (
    <Box pointerEvents="none">
      <CoachmarkPopover
        kind="voice-key-point"
        title={t('coach.keyPoint.title')}
        description={t('coach.keyPoint.description')}
        Icon={PlayIcon}
        // 아래로 띄우면 다음 포인트를 가린다. 위쪽 자리가 모자라면 말풍선이 알아서 뒤집는다
        placement="top"
        align="start"
        avoidCollisions
      >
        {children}
      </CoachmarkPopover>
    </Box>
  );
}

/** 한 문장에서 포인트가 여러 개 나오면 시각이 같다. 초 단위로 같게 보이면 같은 칩이 줄줄이 서지 않게 비교한다 */
function hasSameTime(keyPoint: VoiceNoteKeyPoint, previous: VoiceNoteKeyPoint | undefined) {
  return (
    keyPoint.startMs != null &&
    previous?.startMs != null &&
    formatMediaTime(keyPoint.startMs) === formatMediaTime(previous.startMs)
  );
}
