import SearchIcon from '@assets/toolbar-icons/search.png';
import { WhatsNewEntryNotice } from '@src/features/app-config/whats-new/components/whats-new-entry-notice';
import { useWhatsNewAutoOpen } from '@src/features/app-config/whats-new/hooks/use-whats-new-auto-open';
import { useWhatsNewFeed } from '@src/features/app-config/whats-new/hooks/use-whats-new-feed';
import { SuggestionEntry } from '@src/features/assistant/suggestion/components/suggestion-entry';
import { invalidateEntitlements } from '@src/features/billing/subscription/queries/entitlement-cache';
import { ActivationChecklist } from '@src/features/device/activation/components/activation-checklist';
import { useActivationChecklist } from '@src/features/device/activation/hooks/use-activation-checklist';
import { useMyPendingCoachmark } from '@src/features/device/coachmark/hooks/use-my-pending-coachmark';
import { TodoCommentPane } from '@src/features/engagement/comment/components/todo-comment-pane';
import { TodoCommentTitleBar } from '@src/features/engagement/comment/components/todo-comment-title-bar';
import { TodoDetailSummary } from '@src/features/engagement/comment/components/todo-detail-summary';
import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { MemoExportNotice } from '@src/features/notes/memo/components/memo-export-notice';
import { useIsMemoExportOffered } from '@src/features/notes/memo/hooks/use-is-memo-export-offered';
import { NotificationBellToolbar } from '@src/features/notification/components/notification-bell-toolbar';
import { PushPermissionNotice } from '@src/features/notification/components/push-permission-notice';
import { useIsPushPermissionOffered } from '@src/features/notification/hooks/use-is-push-permission-offered';
import { useIsPushReminderOff } from '@src/features/notification/hooks/use-is-push-reminder-off';
import { useOpenPushOnboarding } from '@src/features/notification/hooks/use-open-push-onboarding';
import { useHasPendingPushNotificationEntry } from '@src/features/notification/hooks/use-push-notification-entry';
import { usePushOnboardingGuardState } from '@src/features/notification/hooks/use-push-onboarding-guard';
import { TodoImportEntryNotice } from '@src/features/planning/todo-import/components/todo-import-entry-notice';
import { useIsTodoImportOffered } from '@src/features/planning/todo-import/hooks/use-is-todo-import-offered';
import { AddTodoRequestEntry } from '@src/features/planning/todo/components/add-todo-request-entry';
import { CalendarYearHint } from '@src/features/planning/todo/components/calendar/calendar-year-hint';
import { FriendCalendar } from '@src/features/planning/todo/components/calendar/friend-calendar';
import { MyCalendar } from '@src/features/planning/todo/components/calendar/my-calendar';
import { RepeatHorizonHint } from '@src/features/planning/todo/components/calendar/repeat-horizon-hint';
import { FriendTodoList } from '@src/features/planning/todo/components/friend-todo-list';
import { TodoCarryOverCard } from '@src/features/planning/todo/components/todo-carry-over-card';
import { TodoDaySummary } from '@src/features/planning/todo/components/todo-day-summary/todo-day-summary';
import { TodoList } from '@src/features/planning/todo/components/todo-list';
import { useCarryOverTodos } from '@src/features/planning/todo/hooks/use-carry-over-todos';
import {
  useFeedDateKey,
  useFeedFriendId,
  useFeedSelectedTodoId,
} from '@src/features/planning/todo/hooks/use-feed-params';
import { useFeedTodoDetailHandoff } from '@src/features/planning/todo/hooks/use-feed-todo-detail-handoff';
import { useStableFeedForeground } from '@src/features/planning/todo/hooks/use-stable-feed-foreground';
import { TodoRevealProvider } from '@src/features/planning/todo/hooks/use-todo-reveal';
import {
  refreshFeedTodos,
  refreshFriendTodos,
} from '@src/features/planning/todo/queries/todo-cache';
import {
  useGetFriendTodosQueryOptions,
  useGetTodosByDateQueryOptions,
} from '@src/features/planning/todo/queries/todo.queries';
import {
  getBottomFeedGuide,
  getTopFeedGuide,
} from '@src/features/planning/todo/utils/feed-guide.view-model';
import { hasRoomForTemperature } from '@src/features/planning/todo/utils/todo-day-summary.geometry';
import { FriendStrip } from '@src/features/social/friend/components/friend-strip';
import type { FriendUser } from '@src/features/social/friend/domains/friend.model';
import {
  type RouteFriend,
  useSuspenseRouteFriend,
} from '@src/features/social/friend/hooks/use-suspense-route-friend';
import { refreshFriends } from '@src/features/social/friend/queries/friend-cache';
import { useGetFriendsInfiniteQueryOptions } from '@src/features/social/friend/queries/friend.queries';
import { InviteEntryBanner } from '@src/features/social/invite/components/invite-entry-banner';
import { useIsInviteAvailable } from '@src/features/social/invite/hooks/use-is-invite-available';
import { useIsInviteOffered } from '@src/features/social/invite/hooks/use-is-invite-offered';
import { useOpenMyInvite } from '@src/features/social/invite/hooks/use-open-my-invite';
import { FriendRemindNudgeAction } from '@src/features/social/nudge/components/friend-remind-nudge-action';
import { FriendTodoNudgeAction } from '@src/features/social/nudge/components/friend-todo-nudge-action';
import { NudgeLimitBanner } from '@src/features/social/nudge/components/nudge-limit-banner';
import { useFriendTodoNudgeMenuAction } from '@src/features/social/nudge/hooks/use-friend-todo-nudge-menu-action';
import { refreshNudges } from '@src/features/social/nudge/queries/todo-nudge-cache';
import { QuickVoice } from '@src/features/voice/components/quick-voice';
import { VoiceNoteDigestNotice } from '@src/features/voice/components/voice-note-digest-notice';
import { WeatherForecastBadge } from '@src/features/weather/components/weather-forecast-badge';
import { refreshWeather } from '@src/features/weather/queries/weather-cache';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { KeyboardBottomGapProvider } from '@src/shared/providers/keyboard-bottom-gap-provider';
import {
  AdaptivePane,
  Box,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  SafeAreaScrollView,
  Spacing,
  AUTOMATIC_SCROLL_EDGES,
  StyledSafeAreaView,
  TintedRefreshControl,
} from '@src/shared/ui';
import {
  useInfiniteQuery,
  usePrefetchQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { Stack, useIsFocused, useRouter } from 'expo-router';
import {
  type ComponentProps,
  type ComponentRef,
  Fragment,
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ScrollView } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { ScrollViewContainer } from 'react-native-reorderable-list';
import { match, P } from 'ts-pattern';

const SEARCH_ICON = process.env.EXPO_OS === 'ios' ? 'magnifyingglass' : SearchIcon;

type FriendFeedView = Exclude<RouteFriend, { status: 'missing' }>;

export default function FeedScreen() {
  const [friendId] = useFeedFriendId();
  const [selectedTodoId] = useFeedSelectedTodoId();

  const router = useRouter();
  const pushOnce = useSingleTap(router.push);
  const { t } = useTranslation('todoSearch');

  const isInviteAvailable = useIsInviteAvailable();
  const { width } = useAppWindow();
  const hasTemperature = hasRoomForTemperature({ width, fontScaleRatio: useFontScaleRatio() });

  // 피드를 내리기 시작하면 위에 떠 있는 친구 줄 안내가 내용을 가리지 않게 닫는다
  const [hasScrolledFeed, setHasScrolledFeed] = useState(false);

  const openMyInvite = useOpenMyInvite();
  const shouldShowCoachmarks = useShouldShowCoachmarks();
  const shouldFriendHintGoFirst = useShouldFriendHintGoFirst({ hasScrolledFeed });

  // 펼친 화면에서 고른 할 일이 있는 채로 접히면 그 할 일과 댓글 위치를 상세 화면으로 넘긴다
  useFeedTodoDetailHandoff();

  return (
    <>
      <NotificationBellToolbar isOnColor>
        <Stack.Toolbar.View hidesSharedBackground>
          <WeatherForecastBadge isTemperatureHidden={!hasTemperature} />
        </Stack.Toolbar.View>
        {/* 내 할 일만 찾아 친구 피드에서는 감춘다 */}
        <Stack.Toolbar.Button
          hidden={friendId != null}
          icon={SEARCH_ICON}
          accessibilityLabel={t('openLabel')}
          onPress={() => pushOnce('/search')}
        />
      </NotificationBellToolbar>
      <TodoDaySummary />
      <AdaptivePane
        primary={
          <Box flex={1} className="bg-background" testID="feed-screen">
            {/* 친구 줄은 세로 레일 밑까지 밀리고 내용만 레일을 피해 스스로 inset을 둔다 */}
            <QueryErrorBoundary fallback={FriendStrip.Error}>
              <Suspense fallback={<FriendStrip.Loading />}>
                <FriendStrip
                  empty={
                    <FriendStrip.Empty
                      onInvite={
                        isInviteAvailable ? () => openMyInvite('friend_strip_empty') : undefined
                      }
                      isHintDismissed={hasScrolledFeed}
                      shouldShowHint={shouldShowCoachmarks}
                    />
                  }
                />
              </Suspense>
            </QueryErrorBoundary>

            {match(friendId)
              .with(P.string, (id) => (
                <Fragment key={id}>
                  <FriendTodosPrefetch friendId={id} />
                  <QueryErrorBoundary fallback={FriendFeed.Error}>
                    <Suspense fallback={<FriendFeed.Loading />}>
                      <FriendFeed />
                    </Suspense>
                  </QueryErrorBoundary>
                </Fragment>
              ))
              .with(undefined, () => (
                <MyFeed
                  onScrollBeginDrag={() => setHasScrolledFeed(true)}
                  shouldShowHint={shouldShowCoachmarks}
                  shouldShowQuickVoiceHint={shouldShowCoachmarks && !shouldFriendHintGoFirst}
                />
              ))
              .exhaustive()}
          </Box>
        }
        secondary={match(selectedTodoId)
          .with(undefined, () => (
            <StyledSafeAreaView edges={['left', 'right']} className="flex-1 bg-background">
              <TodoDetailSummary.Empty />
            </StyledSafeAreaView>
          ))
          .with(P.number, (id) => (
            <KeyboardBottomGapProvider key={id}>
              <StyledSafeAreaView
                edges={['left', 'right']}
                className="flex-1 bg-background"
                testID="todo-detail"
              >
                {/* 펼친 피드의 오른쪽 칸이라 네이티브 헤더가 없어 제목 줄을 직접 둔다 */}
                <TodoCommentPane titleBar={<TodoCommentTitleBar />} />
              </StyledSafeAreaView>
            </KeyboardBottomGapProvider>
          ))
          .exhaustive()}
      />
    </>
  );
}

interface MyFeedProps extends Pick<
  ComponentProps<typeof ScrollViewContainer>,
  'onScrollBeginDrag'
> {
  /** 먼저 뜰 자동 화면(알림 화면·새로운 기능)이 남았으면 false라 말풍선을 미룬다 */
  shouldShowHint: boolean;
  /** 위의 친구 줄 안내가 남아 있으면 false라 고양이 안내부터 미룬다. 말풍선은 한 번에 하나다 */
  shouldShowQuickVoiceHint: boolean;
}

function MyFeed({ onScrollBeginDrag, shouldShowHint, shouldShowQuickVoiceHint }: MyFeedProps) {
  const [selectedDateKey] = useFeedDateKey();
  // 라이브러리가 ref를 컴포넌트 타입으로 적어 두었지만 실제로 오는 값은 ScrollView 노드다
  const scrollRef = useRef<FeedScrollNode>(null);
  // 말풍선은 열 때 잰 자리에 머물러 피드가 움직이는 동안 내렸다가 멈춘 자리에서 다시 잰다
  const [isScrolling, setIsScrolling] = useState(false);
  const isFeedScrolling = useSharedValue(false);
  const markScrolling = (next: boolean) => {
    isFeedScrolling.set(next);
    setIsScrolling(next);
  };
  // 고양이 안내를 끝낸 뒤에 년 보기 안내를 연다
  const [isQuickVoiceHintPending] = useMyPendingCoachmark('quick-voice');
  const shouldShowYearHint = shouldShowQuickVoiceHint && !isQuickVoiceHintPending;
  // 줄을 집어 든 동안 Android의 당겨서 새로고침이 끌기를 가로채지 않게 끈다
  const [isRowHeld, setIsRowHeld] = useState(false);
  const [isRefreshing, handleRefresh] = useRefreshMyFeed();

  const isPushOff = useIsPushReminderOff();
  const { topGuide, isTopGuideDeciding, carryOverTodos, dismissCarryOver } = useTopGuide({
    isRefreshing,
  });
  const whatsNew = useFirstFeedGuides();
  const bottomGuide = useBottomGuide({ isWhatsNewOffered: whatsNew.isReentryVisible });

  return (
    <>
      <ScrollViewContainer
        ref={scrollRef}
        contentInsetAdjustmentBehavior="automatic"
        style={{ flex: 1 }}
        onScrollBeginDrag={(event) => {
          markScrolling(true);
          onScrollBeginDrag?.(event);
        }}
        onScrollEndDrag={() => markScrolling(false)}
        onMomentumScrollBegin={() => markScrolling(true)}
        onMomentumScrollEnd={() => markScrolling(false)}
        refreshControl={
          <TintedRefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            // 새로고침하는 중에 끄면 돌아가던 표시가 멈춘다
            enabled={isRefreshing || !isRowHeld}
          />
        }
      >
        <StyledSafeAreaView edges={AUTOMATIC_SCROLL_EDGES}>
          <AddTodoRequestEntry />
          <MyCalendar
            repeatHorizonHint={<RepeatHorizonHint shouldShowHint={shouldShowHint} />}
            yearHint={<CalendarYearHint shouldShowHint={shouldShowYearHint && !isScrolling} />}
          />

          <Spacing size={12} />

          {match(topGuide)
            .with('carryOver', () => (
              <TodoCarryOverCard
                className="mx-2 mb-3"
                todos={carryOverTodos}
                onDismiss={dismissCarryOver}
              />
            ))
            .with('activation', () => <ActivationChecklist className="mx-4 mb-3" />)
            .with(null, () => null)
            .exhaustive()}

          <QueryErrorBoundary resetKeys={[selectedDateKey]} fallback={TodoList.Error}>
            <Suspense fallback={<TodoList.Loading />}>
              {/* 가입 첫 주에 시작 체크리스트를 띄울지 정하는 동안만 기다린다. 쓰던 사람은 처음부터 목록이다 */}
              {isTopGuideDeciding ? (
                <TodoList.Loading />
              ) : (
                <TodoRevealProvider scrollRef={scrollRef}>
                  <TodoList
                    key={selectedDateKey}
                    isPushOff={isPushOff}
                    onRowHeldChange={setIsRowHeld}
                  />
                </TodoRevealProvider>
              )}
            </Suspense>
          </QueryErrorBoundary>

          <Spacing size={20} />

          {/* 대부분 안 보여 로딩·실패 때 자리를 잡지 않는다 */}
          <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
            <Suspense fallback={null}>
              {match(bottomGuide)
                .with('memoExport', () => <MemoExportNotice className="mx-4 mb-3" />)
                .with('pushPermission', () => <PushPermissionNotice className="mx-4 mb-3" />)
                .with('todoImport', () => <TodoImportEntryNotice className="mx-4 mb-3" />)
                .with('invite', () => <InviteEntryBanner className="mx-4 mb-3" />)
                .with('whatsNew', () => (
                  <WhatsNewEntryNotice
                    className="mx-4 mb-3"
                    onPress={whatsNew.openFromReentry}
                    onDismiss={whatsNew.dismissReentry}
                  />
                ))
                .with(null, () => null)
                .exhaustive()}
            </Suspense>
          </QueryErrorBoundary>

          <QueryErrorBoundary fallback={SuggestionEntry.Error}>
            <Suspense fallback={<SuggestionEntry.Loading />}>
              <SuggestionEntry />
            </Suspense>
          </QueryErrorBoundary>

          <QuickVoice.Spacing />
        </StyledSafeAreaView>
      </ScrollViewContainer>
      <QuickVoice
        isFeedScrolling={isFeedScrolling}
        isRowHeld={isRowHeld}
        shouldShowHint={shouldShowQuickVoiceHint}
        restingNotice={
          <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
            <Suspense fallback={null}>
              <VoiceNoteDigestNotice />
            </Suspense>
          </QueryErrorBoundary>
        }
      />
    </>
  );
}

type FeedScrollNode = ComponentRef<typeof ScrollViewContainer> & ComponentRef<typeof ScrollView>;

function useRefreshMyFeed() {
  const queryClient = useQueryClient();

  return useRefresh(() => {
    // 날씨는 위치부터 다시 읽어 늦을 수 있다. 당김 표시는 할 일만 기다리고 날씨·친구 줄의 실패는 그 칸이 보인다
    refreshWeather(queryClient).catch(noop);
    refreshFriends(queryClient).catch(noop);
    return refreshFeedTodos(queryClient);
  });
}

/** 목록 위 안내 한 칸. 할 일 줄과 같은 순간에 정하고, 날짜를 바꾸거나 새로고침하거나 돌아올 때만 다시 정해 줄을 밀지 않는다 */
function useTopGuide({ isRefreshing }: { isRefreshing: boolean }) {
  const [selectedDateKey] = useFeedDateKey();
  const visitCount = useVisitCount();
  const { carryOverTodos, dismissCarryOver } = useCarryOverTodos();
  const { isVisible: isActivationVisible, isDeciding } = useActivationChecklist();
  // 시작 체크리스트를 띄울지 정하는 동안에도 할 일을 함께 받아 둘이 같은 순간에 뜬다
  const { isSuccess: hasTodos } = useQuery(
    useGetTodosByDateQueryOptions({ date: selectedDateKey }),
  );
  // 할 일 줄이 읽는 시간 표기도 함께 받아 할 일 뒤에 이어 기다리지 않는다
  usePrefetchQuery(useGetPreferenceQueryOptions());

  const guide = getTopFeedGuide({
    hasCarryOverTodos: 0 < carryOverTodos.length,
    isActivationVisible,
  });
  const decisionKey = [selectedDateKey, visitCount, isRefreshing, hasTodos && !isDeciding].join();
  const [decided, setDecided] = useState({ decisionKey, guide });
  if (decided.decisionKey !== decisionKey) {
    setDecided({ decisionKey, guide });
  }

  return {
    topGuide: decided.guide,
    isTopGuideDeciding: isDeciding,
    carryOverTodos,
    dismissCarryOver,
  };
}

/** 목록 아래 안내 한 칸. 앞 차례가 없다고 정해진 뒤에만 다음 차례를 물어 조회를 늘리지 않는다 */
function useBottomGuide({ isWhatsNewOffered }: { isWhatsNewOffered: boolean }) {
  const isMemoExportOffered = useIsMemoExportOffered();
  const isPushPermissionOffered = useIsPushPermissionOffered({
    isEnabled: isMemoExportOffered === false,
  });
  const isTodoImportOffered = useIsTodoImportOffered({
    isEnabled: isPushPermissionOffered === false,
  });
  const isInviteOffered = useIsInviteOffered({ isEnabled: isTodoImportOffered === false });

  return getBottomFeedGuide({
    memoExport: isMemoExportOffered,
    pushPermission: isPushPermissionOffered,
    todoImport: isTodoImportOffered,
    invite: isInviteOffered,
    whatsNew: isWhatsNewOffered,
  });
}

/** 이 화면을 보기 시작한 횟수. 다른 화면에 다녀오면 는다 */
function useVisitCount(): number {
  const isFocused = useIsFocused();
  const [visit, setVisit] = useState({ isFocused, count: 0 });
  if (visit.isFocused !== isFocused) {
    setVisit({ isFocused, count: visit.count + (isFocused ? 1 : 0) });
  }

  return visit.count;
}

function FriendFeed() {
  const routeFriend = useSuspenseRouteFriend();

  return match(routeFriend)
    .with({ status: 'missing' }, () => <ReturnToMyFeed />)
    .with({ status: P.union('loading', 'error', 'ready') }, (view) => (
      <FriendFeed.Contents view={view} />
    ))
    .exhaustive();
}

/** 친구 피드 뼈대 하나. 친구를 읽는 동안·실패·다 읽은 뒤가 같은 자리에 그려져 상태가 바뀌어도 칸이 밀리지 않는다 */
function FriendFeedContents({ view }: { view: FriendFeedView }) {
  const [selectedDateKey] = useFeedDateKey();

  const queryClient = useQueryClient();

  // 콕 남은 횟수는 권한 스냅샷이 원본이라 함께 다시 받는다
  const [isRefreshing, handleRefresh] = useRefresh(() =>
    Promise.all([
      refreshFriendTodos(queryClient),
      refreshNudges(queryClient),
      invalidateEntitlements(queryClient),
    ]),
  );

  return (
    <SafeAreaScrollView
      className="flex-1"
      contentContainerClassName="grow"
      refreshControl={
        view.status === 'ready' ? (
          <TintedRefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />
        ) : undefined
      }
    >
      {/* 친구인지 확인한 뒤에만 친구의 달력을 받는다. 그 전에는 빈 달력이 같은 자리를 잡는다 */}
      {match(view)
        .with({ status: 'ready' }, () => <FriendCalendar />)
        .with({ status: P.union('loading', 'error') }, () => <FriendCalendar.Empty />)
        .exhaustive()}

      <Spacing size={8} />

      {/* 콕 한도는 친구와 무관해 친구를 읽는 동안·실패해도 같은 자리에 스스로 그린다 */}
      <Box className="px-4">
        <QueryErrorBoundary fallback={NudgeLimitBanner.Error}>
          <Suspense fallback={<NudgeLimitBanner.Loading />}>
            <NudgeLimitBanner />
          </Suspense>
        </QueryErrorBoundary>
      </Box>

      <Spacing size={16} />

      <Box className="grow px-4 pb-6">
        {match(view)
          .with({ status: 'loading' }, () => <FriendTodoList.Loading />)
          .with({ status: 'error' }, ({ error, reset }) => (
            <FriendTodoList.Error error={error} reset={reset} />
          ))
          .with({ status: 'ready' }, ({ friend }) => (
            <QueryErrorBoundary
              resetKeys={[friend.id, selectedDateKey]}
              fallback={FriendTodoList.Error}
            >
              <Suspense fallback={<FriendTodoList.Loading />}>
                <FriendNudgeTodoList key={selectedDateKey} friend={friend} />
              </Suspense>
            </QueryErrorBoundary>
          ))
          .exhaustive()}
      </Box>
    </SafeAreaScrollView>
  );
}
FriendFeed.Contents = FriendFeedContents;

function FriendFeedLoading() {
  return <FriendFeed.Contents view={{ status: 'loading' }} />;
}
FriendFeed.Loading = FriendFeedLoading;

function FriendFeedError({ error, reset }: QueryErrorFallbackProps) {
  return <FriendFeed.Contents view={{ status: 'error', error, reset }} />;
}
FriendFeed.Error = FriendFeedError;

/** 콕 버튼·메뉴처럼 친구와 날짜가 필요한 행동을 피드가 한 번 읽어 목록에 넘긴다 */
function FriendNudgeTodoList({ friend }: { friend: FriendUser }) {
  const [selectedDateKey] = useFeedDateKey();
  const getNudgeMenuAction = useFriendTodoNudgeMenuAction({ friend, selectedDateKey });

  return (
    <FriendTodoList
      renderRowAction={(todo) => (
        <FriendTodoNudgeAction todo={todo} friend={friend} selectedDateKey={selectedDateKey} />
      )}
      findMenuAction={getNudgeMenuAction}
      emptyAction={<FriendRemindNudgeAction friend={friend} />}
    />
  );
}

/** 링크로 처음 연 친구 피드. 친구인지 확인하는 동안 그날 할 일을 함께 받아 확인 → 할 일 순서로 기다리지 않는다 */
function FriendTodosPrefetch({ friendId }: { friendId: string }) {
  const [selectedDateKey] = useFeedDateKey();

  usePrefetchQuery(
    useGetFriendTodosQueryOptions({ friendUserId: friendId, date: selectedDateKey }),
  );

  return null;
}

// <Redirect>는 피드 탭 첫 화면을 replace해 화면이 다시 마운트된다. 같은 화면에서 친구 선택만 지운다
function ReturnToMyFeed() {
  const [, setFriendId] = useFeedFriendId();

  useEffect(() => {
    setFriendId(undefined);
  }, [setFriendId]);

  return null;
}

/** 첫 피드는 알림 화면 → 새로운 기능 → 말풍선 순서라 앞 화면을 열지 정해진 뒤에만 말풍선을 띄운다 */
function useShouldShowCoachmarks(): boolean {
  const isPushOnboardingSettled = useIsPushOnboardingSettled();
  const { shouldShowCoachmarks } = useWhatsNewAutoOpen({
    isOnboardingSettled: isPushOnboardingSettled,
  });

  return shouldShowCoachmarks;
}

/** 말풍선은 한 번에 하나다. 친구가 없어 친구 줄 안내가 남았으면 그 안내를 닫거나 피드를 내린 뒤에 다음 안내를 연다 */
function useShouldFriendHintGoFirst({ hasScrolledFeed }: { hasScrolledFeed: boolean }): boolean {
  const [isFriendHintPending] = useMyPendingCoachmark('friend-strip');
  const { data: friends } = useInfiniteQuery(useGetFriendsInfiniteQueryOptions());

  return isFriendHintPending && !hasScrolledFeed && (friends?.items.length ?? 0) === 0;
}

/** 앱이 앞에 안정적으로 떠 있으면(로그인, 알림 이동 없음) 알림 켜기 화면을 열고, 그 화면이 정해진 뒤 새로운 기능 안내를 연다 */
function useFirstFeedGuides() {
  const authStatus = useAuthStatus();
  const hasPendingNavigation = useHasPendingPushNotificationEntry();
  const isPushOnboardingSettled = useIsPushOnboardingSettled();
  const isStable = useStableFeedForeground({ authStatus, hasPendingNavigation });

  useOpenPushOnboarding({ isStable });

  return useWhatsNewFeed({ isStable, isOnboardingSettled: isPushOnboardingSettled });
}

/** 알림 켜기 화면을 열지 정해졌고 열지 않는다. 그 뒤에야 다음 자동 화면(새 기능 안내·말풍선)을 연다 */
function useIsPushOnboardingSettled(): boolean {
  return usePushOnboardingGuardState() === 'closed';
}
