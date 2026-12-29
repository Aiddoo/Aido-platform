import type { TodoCommentSort } from '@aido/api/vocabulary';
import { useMyPendingCoachmark } from '@src/features/device/coachmark/hooks/use-my-pending-coachmark';
import { useTodoId } from '@src/features/planning/todo/hooks/use-todo-params';
import { invalidateTodoDetails } from '@src/features/planning/todo/queries/todo-cache';
import { useTrack } from '@src/shared/analytics';
import { ANIMATION } from '@src/shared/constants/animation';
import { useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useIsAnimationActive } from '@src/shared/hooks/use-is-animation-active';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTranslation } from '@src/shared/i18n';
import { useLanguage } from '@src/shared/providers/language-provider';
import {
  Box,
  HeartFilledIcon,
  InfiniteList,
  InlineAlert,
  Result,
  Text,
  ThreadLineBranch,
  useAppToast,
  VStack,
  CommentIllustration,
} from '@src/shared/ui';
import { formatCompactCount } from '@src/shared/utils/number-format';
import { useInfiniteQuery, useQueryClient, useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { noop, range } from 'es-toolkit';
import { PressableFeedback, Spinner } from 'heroui-native';
import {
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from 'react';
import { type ScrollViewProps, StyleSheet, type View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { match } from 'ts-pattern';

import { TODO_COMMENT_HIGHLIGHT_DURATION_MS } from '../constants/todo-comment.constants';
import {
  type TodoCommentThread,
  type TodoCommentThreadAnchor,
  TodoCommentThreadPolicy,
} from '../domains/todo-comment-thread.model';
import { useThreadExpansion } from '../hooks/use-todo-comment-expansion';
import { useTodoCommentParams } from '../hooks/use-todo-comment-params';
import {
  useIsTodoCommentHighlighted,
  useTodoCommentReveal,
} from '../hooks/use-todo-comment-reveal';
import { ensureTodoCommentReplies, invalidateTodoComments } from '../queries/todo-comment-cache';
import {
  type TodoCommentRepliesOptions,
  useGetTodoCommentRepliesInfiniteQueryOptions,
  useGetTodoCommentThreadsInfiniteQueryOptions,
} from '../queries/todo-comment.queries';
import {
  getCollapsedHiddenReplyCount,
  getReplyFooter,
  type ThreadExpansion,
} from '../utils/todo-comment-replies.view-model';
import {
  MORE_REPLIES_ROW_HEIGHT_PT,
  TODO_COMMENT_ROW_INSET,
  TODO_COMMENT_THREAD,
} from '../utils/todo-comment-row.geometry';
import { TodoCommentRow } from './todo-comment-row';
import { TodoCommentScrollView } from './todo-comment-scroll-view';

const LOADING_ROW_COUNT = 3;
const ANCHOR_VIEW_POSITION = 0.2;
const HINT_HEART_SIZE = 20;
const HINT_PULSE = { delayMs: 1200, peakScale: 1.28 } as const;

const HIGHLIGHT_FADE_IN_MS = 120;
const HIGHLIGHT_FADE_OUT_MS = ANIMATION.durationMs.emphasis;
/** 알림으로 연 묶음으로 목록이 먼저 옮겨 간 뒤 강조한 줄을 작성 바 위로 올린다 */
const HIGHLIGHT_REVEAL_DELAY_MS = 450;

type ThreadListProps = ComponentProps<typeof InfiniteList<TodoCommentThread>>;

interface TodoCommentThreadListProps extends Omit<
  ThreadListProps,
  | 'data'
  | 'keyExtractor'
  | 'renderItem'
  | 'renderScrollComponent'
  | 'refreshing'
  | 'onRefresh'
  | 'hasNextPage'
  | 'isFetchingNextPage'
  | 'isFetchNextPageError'
  | 'fetchNextPage'
  | 'ListEmptyComponent'
  | 'ListHeaderComponent'
  | 'extraData'
> {
  /** 댓글 위에서 함께 스크롤되는 것 */
  header: ReactNode;
}

/** 바깥 스크롤은 키보드를 따라가는 하나뿐이고 묶음 행만 가상화한다 */
export function TodoCommentThreadList({ header, ...props }: TodoCommentThreadListProps) {
  const { t } = useTranslation('todoComment');
  const [todoId] = useTodoId();
  const [{ sort, comment }] = useTodoCommentParams();
  const queryClient = useQueryClient();
  const { listRef } = useTodoCommentReveal();
  const threadsQuery = useSuspenseInfiniteQuery(
    useGetTodoCommentThreadsInfiniteQueryOptions({
      todoId,
      sort,
      anchorCommentId: comment ?? null,
    }),
  );
  const { threads, anchor } = threadsQuery.data;
  const [isRefreshing, handleRefresh] = useRefresh(
    () =>
      Promise.all([
        invalidateTodoDetails(queryClient, { todoId }),
        invalidateTodoComments(queryClient, { todoId }),
      ]),
    todoId,
  );
  useScrollToAnchor({ threads, anchor });
  useScrollToTopOnSortChange(sort);
  const renderItem = ({ item }: { item: TodoCommentThread }) => (
    <Thread thread={item} anchor={anchor} />
  );

  return (
    <InfiniteList
      {...props}
      ref={listRef}
      // 알림으로 연 댓글이 바뀌면 새 위치로 처음부터 그린다. 정렬은 미리 받은 목록이라 다시 마운트하지 않는다(FlashList가 다시 재는 동안 행이 빈다)
      key={[todoId, comment].join(':')}
      data={threads}
      keyExtractor={getThreadKey}
      renderItem={renderItem}
      renderScrollComponent={renderThreadListScrollView}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <>
          {header}
          {threads.length > 0 && <DoubleTapHint className="mx-4 mt-3 mb-1" />}
          {threadsQuery.hasPreviousPage && (
            <PreviousThreadsButton
              isLoading={threadsQuery.isFetchingPreviousPage}
              onPress={() => {
                // 실패는 조회 캐시가 보고하고 버튼이 그대로 남아 다시 누를 수 있다
                threadsQuery.fetchPreviousPage().catch(noop);
              }}
            />
          )}
        </>
      }
      ListEmptyComponent={
        <Result
          icon={<CommentIllustration size="block" />}
          placement="inline"
          title={t('list.emptyDescription')}
        />
      }
      hasNextPage={threadsQuery.hasNextPage}
      isFetchingNextPage={threadsQuery.isFetchingNextPage}
      isFetchNextPageError={threadsQuery.isFetchNextPageError}
      fetchNextPage={threadsQuery.fetchNextPage}
      refreshing={isRefreshing}
      onRefresh={handleRefresh}
    />
  );
}

function TodoCommentThreadListLoading() {
  return (
    <VStack testID="todo-comment-thread-list-loading">
      {range(LOADING_ROW_COUNT).map((index) => (
        <TodoCommentRow.Loading key={index} />
      ))}
    </VStack>
  );
}
TodoCommentThreadList.Loading = TodoCommentThreadListLoading;

function PreviousThreadsButton({
  isLoading,
  onPress,
}: {
  isLoading: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation('todoComment');

  return (
    <PressableFeedback
      className="min-h-11 flex-row items-center justify-center gap-2"
      isDisabled={isLoading}
      accessibilityRole="button"
      accessibilityState={{ busy: isLoading }}
      onPress={onPress}
    >
      {isLoading && <Spinner size="sm" />}
      <Text size="e1" weight="semibold" color="muted">
        {t('list.loadPrevious')}
      </Text>
    </PressableFeedback>
  );
}

interface ThreadProps {
  thread: TodoCommentThread;
  anchor: TodoCommentThreadAnchor | null;
}

/** 한 묶음: 댓글과 그 답글. 목록이 줄을 재활용해도 메뉴·좋아요 상태가 다른 댓글로 넘어가지 않게 댓글마다 key로 새로 만든다 */
function Thread({ thread, anchor }: ThreadProps) {
  const { comment } = thread;
  const hasReplies = TodoCommentThreadPolicy.hasReplies(thread);
  const isAnchored = anchor?.threadCommentId === comment.id && anchor.replyId == null;

  return (
    <VStack className="pb-2" testID={`todo-comment-thread-${comment.id}`}>
      {isAnchored ? (
        <AnchoredCommentRow key={comment.id} comment={comment} hasMore={hasReplies} />
      ) : (
        <TodoCommentRow key={comment.id} comment={comment} hasMore={hasReplies} />
      )}
      {hasReplies && <Replies key={`${comment.id}-replies`} thread={thread} anchor={anchor} />}
    </VStack>
  );
}

/** 펼치면 그 자리에서 답글 페이지를 이어 붙여 위 행은 움직이지 않고 아래로만 늘어난다 */
function Replies({ thread, anchor }: ThreadProps) {
  const { t } = useTranslation('todoComment');
  const { resolvedLanguage } = useLanguage();
  const { todoId } = thread.comment;
  const { trackEvent } = useTrack();
  const anchoredReplyId = TodoCommentThreadPolicy.findAnchoredReplyId(thread, anchor);
  // 알림으로 연 답글은 사용자가 보려고 고른 것이라 직접 펼친 것으로 본다
  const [expansion, setExpansion] = useThreadExpansion(thread.comment.id, {
    isExpanded: anchoredReplyId != null,
    source: 'user',
  });
  const queryClient = useQueryClient();
  const repliesOptions = useGetTodoCommentRepliesInfiniteQueryOptions({
    todoId,
    commentId: thread.comment.id,
    aroundReplyId: anchoredReplyId,
  });

  const formatCount = (count: number) => ({
    count,
    formatted: formatCompactCount(count, resolvedLanguage),
  });
  // 펼친 뒤 실제로 불러온 답글 수를 페이지가 도착한 다음에 보낸다
  const trackLoadedCount = (loadedCount: number) =>
    trackEvent('todo_comment_replies_expanded', { todo_id: todoId, loaded_count: loadedCount });

  if (expansion.isExpanded) {
    return (
      <Replies.Pages
        thread={thread}
        anchoredReplyId={anchoredReplyId}
        expansion={expansion}
        options={repliesOptions}
        onLoaded={trackLoadedCount}
        onHide={() => setExpansion({ isExpanded: false, source: 'user' })}
      />
    );
  }

  const preview = thread.previewReply;
  const hiddenCount = getCollapsedHiddenReplyCount(thread);

  return (
    <VStack>
      {preview != null && (
        <TodoCommentRow key={preview.id} comment={preview} hasMore={hiddenCount > 0} />
      )}
      {hiddenCount > 0 && (
        <MoreRepliesRow
          label={t(preview == null ? 'replies.view' : 'replies.viewMore', formatCount(hiddenCount))}
          onPress={() => {
            setExpansion({ isExpanded: true, source: 'user' });
            ensureTodoCommentReplies(queryClient, repliesOptions)
              .then((loadedReplies) => trackLoadedCount(loadedReplies.length))
              // 실패는 조회 캐시가 보고하고 답글 줄이 다시 시도 줄로 바뀐다
              .catch(noop);
          }}
        />
      )}
    </VStack>
  );
}

interface RepliesPagesProps {
  thread: TodoCommentThread;
  anchoredReplyId: string | null;
  expansion: ThreadExpansion;
  options: TodoCommentRepliesOptions;
  onLoaded: (count: number) => void;
  onHide: () => void;
}

// 접어 둔 묶음에는 목록이 준 대표 답글만 필요하다. 펼칠 때부터 페이지 캐시를 구독한다.
function RepliesPages({
  thread,
  anchoredReplyId,
  expansion,
  options,
  onLoaded,
  onHide,
}: RepliesPagesProps) {
  const { t } = useTranslation('todoComment');
  const { resolvedLanguage } = useLanguage();
  const repliesQuery = useInfiniteQuery(options);
  const replies = repliesQuery.data;

  if (replies == null) {
    return repliesQuery.isError ? (
      <MoreRepliesRow
        label={t('replies.retry')}
        onPress={() => {
          // 실패는 조회 캐시가 보고하고 다시 시도 줄이 그대로 남는다
          repliesQuery.refetch().catch(noop);
        }}
      />
    ) : (
      <TodoCommentRow.Loading isReply />
    );
  }

  const { hasNextPage, hasPreviousPage, isFetchingNextPage } = repliesQuery;
  const remaining = TodoCommentThreadPolicy.getRemainingReplyCount(thread, replies.length);
  const viewMoreLabel = t('replies.viewMore', {
    count: remaining,
    formatted: formatCompactCount(remaining, resolvedLanguage),
  });
  const footer = getReplyFooter(thread, { loadedCount: replies.length, hasNextPage, expansion });
  const lastReplyId = footer === 'none' && !isFetchingNextPage ? replies.at(-1)?.id : null;

  return (
    <VStack>
      {hasPreviousPage && (
        <MoreRepliesRow
          hasMore
          label={viewMoreLabel}
          onPress={() => {
            // 실패는 조회 캐시가 보고하고 버튼이 그대로 남아 다시 누를 수 있다
            repliesQuery.fetchPreviousPage().catch(noop);
          }}
        />
      )}
      {replies.map((reply) =>
        reply.id === anchoredReplyId ? (
          <AnchoredCommentRow key={reply.id} comment={reply} hasMore={reply.id !== lastReplyId} />
        ) : (
          <TodoCommentRow key={reply.id} comment={reply} hasMore={reply.id !== lastReplyId} />
        ),
      )}
      {isFetchingNextPage ? (
        <TodoCommentRow.Loading isReply />
      ) : (
        match(footer)
          .with('viewMore', () => (
            <MoreRepliesRow
              label={viewMoreLabel}
              onPress={() => {
                repliesQuery
                  .fetchNextPage()
                  .then((result) => onLoaded(result.data?.length ?? replies.length))
                  // 실패는 조회 캐시가 보고하고 버튼이 그대로 남아 다시 누를 수 있다
                  .catch(noop);
              }}
            />
          ))
          .with('hide', () => <MoreRepliesRow label={t('replies.hide')} onPress={onHide} />)
          .with('none', () => null)
          .exhaustive()
      )}
    </VStack>
  );
}
Replies.Pages = RepliesPages;

interface MoreRepliesRowProps extends Pick<ComponentProps<typeof PressableFeedback>, 'onPress'> {
  label: string;
  /** 앞 답글을 더 받는 줄처럼 아래에 답글이 이어지는지 */
  hasMore?: boolean;
}

/** 실 끝에 매달린 더 보기·숨기기·다시 시도. 글자가 커져도 높이가 그대로라 실이 어긋나지 않는다 */
function MoreRepliesRow({ label, hasMore = false, onPress }: MoreRepliesRowProps) {
  return (
    <Box
      className="pr-4"
      style={{ height: MORE_REPLIES_ROW_HEIGHT_PT, paddingLeft: TODO_COMMENT_ROW_INSET.reply.left }}
    >
      <ThreadLineBranch
        x={TODO_COMMENT_THREAD.x}
        {...TODO_COMMENT_THREAD.moreReplies}
        hasMore={hasMore}
      />
      <PressableFeedback
        className="h-full justify-center self-start pe-3"
        accessibilityRole="button"
        // 한 줄로 잘려도 다 읽히게 이름을 따로 준다
        accessibilityLabel={label}
        onPress={onPress}
      >
        <Text size="e1" weight="semibold" color="muted" numberOfLines={1}>
          {label}
        </Text>
      </PressableFeedback>
    </Box>
  );
}

/** 알림이나 링크로 연 글. 이 줄만 강조를 구독해 작성 바 위로 올라오고 잠깐 물든다 */
function AnchoredCommentRow(
  props: Pick<ComponentProps<typeof TodoCommentRow>, 'comment' | 'hasMore'>,
) {
  const rowRef = useRef<ComponentRef<typeof View>>(null);
  const { showAboveComposer } = useTodoCommentReveal();
  const isHighlighted = useIsTodoCommentHighlighted(props.comment.id);
  const showRow = useEffectEvent(() => showAboveComposer(rowRef));

  useEffect(() => {
    if (!isHighlighted) {
      return;
    }
    const timer = setTimeout(() => showRow(), HIGHLIGHT_REVEAL_DELAY_MS);

    return () => clearTimeout(timer);
  }, [isHighlighted]);

  return (
    <Box ref={rowRef} collapsable={false}>
      {isHighlighted && <RowHighlight />}
      <TodoCommentRow {...props} />
    </Box>
  );
}

function RowHighlight() {
  // 동작 줄이기는 서서히 바뀌지 않고 강조가 끝날 때까지 그대로 보인다
  const isStill = useEffectLevel() === 'still';
  const opacity = useSharedValue(isStill ? 1 : 0);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  useEffect(() => {
    if (isStill) {
      opacity.set(1);
      return;
    }
    opacity.set(
      withSequence(
        withTiming(1, { duration: HIGHLIGHT_FADE_IN_MS }),
        withDelay(
          TODO_COMMENT_HIGHLIGHT_DURATION_MS - HIGHLIGHT_FADE_IN_MS - HIGHLIGHT_FADE_OUT_MS,
          withTiming(0, { duration: HIGHLIGHT_FADE_OUT_MS }),
        ),
      ),
    );

    return () => cancelAnimation(opacity);
  }, [isStill, opacity]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, style]}
      testID="todo-comment-highlight"
    >
      <Box className="mx-2 flex-1 rounded-field bg-accent-soft" />
    </Animated.View>
  );
}

/** 계정당 한 번. 처음 두 번 탭하거나 닫으면 다시 보이지 않는다 */
function DoubleTapHint({ className }: { className?: string }) {
  const { t } = useTranslation('todoComment');
  const { trackEvent } = useTrack();
  const [isPending, complete] = useMyPendingCoachmark('comment-double-tap');

  if (!isPending) {
    return null;
  }

  return (
    <InlineAlert
      accessibilityRole="alert"
      testID="todo-comment-double-tap-hint"
      className={className}
      image={<PulsingHeart />}
      description={t('hint.doubleTap')}
      onDismiss={() => {
        complete();
        trackEvent('todo_comment_hint_dismissed', { kind: 'double_tap', reason: 'close' });
      }}
      dismissLabel={t('hint.dismiss')}
    />
  );
}

function PulsingHeart() {
  const fontScaledSize = useFontScaledSize();
  const isAnimating = useIsAnimationActive();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  useEffect(() => {
    if (!isAnimating) {
      scale.set(1);
      return;
    }
    scale.set(
      withRepeat(
        withSequence(
          withDelay(HINT_PULSE.delayMs, withSpring(HINT_PULSE.peakScale)),
          withSpring(1),
        ),
        -1,
      ),
    );

    return () => cancelAnimation(scale);
  }, [isAnimating, scale]);

  return (
    <Animated.View style={style}>
      <HeartFilledIcon
        width={fontScaledSize(HINT_HEART_SIZE)}
        height={fontScaledSize(HINT_HEART_SIZE)}
        colorClassName="text-danger"
      />
    </Animated.View>
  );
}

/** 다시 마운트하지 않아 FlashList가 첫 행 자리를 지키려 스크롤을 옮기므로 그 보정이 끝난 같은 커밋에서 맨 위로 올린다 */
function useScrollToTopOnSortChange(sort: TodoCommentSort) {
  const { listRef } = useTodoCommentReveal();
  const shownSortRef = useRef(sort);

  useLayoutEffect(() => {
    if (shownSortRef.current === sort) {
      return;
    }
    shownSortRef.current = sort;
    listRef.current?.scrollToTop({ animated: false });
  }, [listRef, sort]);
}

/** 알림으로 연 묶음으로 한 번만 옮기고 그 글을 잠깐 강조한다. 그 글이 사라졌으면 알리고 목록 맨 위를 보인다 */
function useScrollToAnchor({
  threads,
  anchor,
}: {
  threads: readonly TodoCommentThread[];
  anchor: TodoCommentThreadAnchor | null;
}) {
  const [{ comment }] = useTodoCommentParams();
  const { listRef, highlight, clearHighlight } = useTodoCommentReveal();
  const toast = useAppToast();
  const { t } = useTranslation('todoComment');
  const handledCommentRef = useRef<string | null>(null);

  useEffect(() => {
    if (comment == null || handledCommentRef.current === comment) {
      return;
    }
    handledCommentRef.current = comment;

    if (anchor == null) {
      // 앞서 연 위치의 강조가 남아 있으면 남은 시간을 기다리지 않고 끈다
      clearHighlight();
      toast.warning(t('toasts.anchorMissing'));

      return;
    }

    highlight(anchor.replyId ?? anchor.threadCommentId);
    const index = threads.findIndex((thread) => thread.comment.id === anchor.threadCommentId);
    if (index >= 0) {
      listRef.current
        ?.scrollToIndex({ index, viewPosition: ANCHOR_VIEW_POSITION, animated: true })
        // 스크롤하지 못해도 강조는 이미 켰다
        .catch(noop);
    }
  }, [anchor, clearHighlight, comment, highlight, listRef, t, threads, toast]);
}

function getThreadKey(thread: TodoCommentThread) {
  return thread.comment.id;
}

function renderThreadListScrollView(props: ScrollViewProps) {
  return <TodoCommentScrollView {...props} />;
}
