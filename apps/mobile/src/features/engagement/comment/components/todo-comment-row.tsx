import { useHaptics } from '@src/bootstrap/providers/di-context';
import { useMyPendingCoachmark } from '@src/features/device/coachmark/hooks/use-my-pending-coachmark';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { useTrack } from '@src/shared/analytics';
import { formatRelativeTimeLabel } from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  getTouchTargetInset,
  HStack,
  ICON_COUNT_BUTTON_INK_INSET,
  IconButton,
  MoreIcon,
  Text,
  TextSkeleton,
  ThreadLineBranch,
  ThreadLineTrunk,
  useOpenSheet,
  VStack,
  BlockIcon,
  CopyIcon,
  EditIcon,
  FlagIcon,
  SettingsListGroup,
  TrashIcon,
} from '@src/shared/ui';
import {
  getAccessibilityActionProps,
  type NamedAccessibilityAction,
} from '@src/shared/utils/accessibility-actions';
import { cn } from '@src/shared/utils/cn';
import { useMutation } from '@tanstack/react-query';
import { compact } from 'es-toolkit';
import { Chip, PressableFeedback, Skeleton } from 'heroui-native';
import {
  type ComponentRef,
  type Ref,
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import type { View } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  useLongPressGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { match } from 'ts-pattern';

import { toReplyFormValues } from '../apis/todo-comment.mapper';
import { type TodoComment, TodoCommentPolicy } from '../domains/todo-comment.model';
import type { TodoCommentActions } from '../hooks/use-todo-comment-actions';
import { useTodoCommentActions } from '../hooks/use-todo-comment-actions';
import { useTodoCommentForm } from '../hooks/use-todo-comment-form';
import { useTodoCommentHeartFlight } from '../hooks/use-todo-comment-heart-flight';
import { useTodoCommentReveal } from '../hooks/use-todo-comment-reveal';
import { useSetTodoCommentLikeMutationOptions } from '../queries/todo-comment.mutations';
import type { HeartPoint } from '../utils/todo-comment-heart-flight.geometry';
import {
  TODO_COMMENT_AVATAR_GAP_PT,
  TODO_COMMENT_AVATAR_PT,
  TODO_COMMENT_ROW_INSET,
  TODO_COMMENT_THREAD,
} from '../utils/todo-comment-row.geometry';
import { TodoCommentAuthorAvatar } from './todo-comment-author-avatar';
import { TodoCommentLikeButton } from './todo-comment-like-button';

const MORE_ICON_SIZE = 18;
/** `min-h-6` */
const MORE_BUTTON_HEIGHT = 24;

interface TodoCommentRowProps {
  comment: TodoComment;
  /** 아래에 답글이나 더 보기 줄이 이어져 실이 내려가는지 */
  hasMore?: boolean;
}

/** 댓글이나 답글 하나. 답글은 댓글의 실에 매달린다 */
export function TodoCommentRow({ comment, hasMore = false }: TodoCommentRowProps) {
  const rowRef = useRef<ComponentRef<typeof View>>(null);
  const status = TodoCommentPolicy.getStatus(comment);
  const isReply = TodoCommentPolicy.isReply(comment);
  const { left, top } = TODO_COMMENT_ROW_INSET[isReply ? 'reply' : 'comment'];

  return (
    <Box
      ref={rowRef}
      collapsable={false}
      className="pr-4"
      style={{ paddingLeft: left, paddingTop: top }}
    >
      {isReply && (
        <ThreadLineBranch
          x={TODO_COMMENT_THREAD.x}
          {...TODO_COMMENT_THREAD.reply}
          hasMore={hasMore}
        />
      )}
      {!isReply && hasMore && (
        <ThreadLineTrunk x={TODO_COMMENT_THREAD.x} top={TODO_COMMENT_THREAD.top} />
      )}
      <HStack gap={TODO_COMMENT_AVATAR_GAP_PT} align="start">
        <TodoCommentAuthorAvatar
          author={comment.author}
          size={isReply ? 'sm' : 'md'}
          className={cn(status !== 'active' && 'opacity-40')}
        />
        <VStack flex={1} className="min-w-0">
          {match(status)
            .with('active', () => <ActiveComment comment={comment} rowRef={rowRef} />)
            .with('deleted', 'blockedAuthor', (state) => <HiddenComment state={state} />)
            .exhaustive()}
        </VStack>
      </HStack>
    </Box>
  );
}

/** 받는 동안 같은 자리를 잡는 한 줄. 답글은 묶음의 마지막 줄로 실을 맺는다 */
function TodoCommentRowLoading({ isReply = false }: { isReply?: boolean }) {
  const kind = isReply ? 'reply' : 'comment';
  const { left, top } = TODO_COMMENT_ROW_INSET[kind];
  const avatarSize = TODO_COMMENT_AVATAR_PT[kind];

  return (
    <Box className="pr-4" style={{ paddingLeft: left, paddingTop: top }}>
      {isReply && (
        <ThreadLineBranch
          x={TODO_COMMENT_THREAD.x}
          {...TODO_COMMENT_THREAD.reply}
          hasMore={false}
        />
      )}
      <HStack gap={TODO_COMMENT_AVATAR_GAP_PT} align="start">
        <Skeleton className="rounded-full" style={{ width: avatarSize, height: avatarSize }} />
        <VStack flex={1} className="min-w-0">
          <TextSkeleton size="b4" className="w-28" />
          <TextSkeleton size="b3" className="w-4/5" />
          <Box className="h-11 justify-center">
            <TextSkeleton size="e1" className="w-16" />
          </Box>
        </VStack>
      </HStack>
    </Box>
  );
}
TodoCommentRow.Loading = TodoCommentRowLoading;

interface ActiveCommentProps {
  comment: TodoComment;
  rowRef: RefObject<ComponentRef<typeof View> | null>;
}

/** 지우지도 차단하지도 않은 글. 본문 두 번 누르기와 하트 단추가 좋아요 요청 하나를 함께 쓴다 */
function ActiveComment({ comment, rowRef }: ActiveCommentProps) {
  const bodyRef = useRef<ComponentRef<typeof View>>(null);
  const heartRef = useRef<ComponentRef<typeof View>>(null);
  const [popCount, setPopCount] = useState(0);
  const actions = useTodoCommentActions(comment, { rowRef });
  const openSheet = useOpenSheet();
  const heartFlight = useTodoCommentHeartFlight();
  const { mutate: setLike } = useMutation(
    useSetTodoCommentLikeMutationOptions({ todoId: comment.todoId, commentId: comment.id }),
  );
  const accessibilityActions = compact([
    actions.edit,
    actions.copy,
    actions.remove,
    actions.report,
    actions.block,
  ]);
  const hasActions = accessibilityActions.length > 0;

  const popHeart = () => setPopCount((count) => count + 1);

  const openActions = async () => {
    const action = await openSheet<NamedAccessibilityAction>((close) => (
      <TodoCommentRow.Actions comment={comment} actions={actions} onChange={close} />
    ));
    action?.onAction();
  };

  const cancelHeartFlight = useEffectEvent(() => heartFlight.cancel(comment.id));
  useEffect(() => () => cancelHeartFlight(), []);

  return (
    <>
      <HStack gap={4} align="start">
        <AuthorLine comment={comment} />
        {hasActions && (
          <MoreButton testID={`todo-comment-more-${comment.id}`} onPress={openActions} />
        )}
      </HStack>
      <CommentText
        ref={bodyRef}
        comment={comment}
        accessibilityActions={accessibilityActions}
        onDoubleTap={(tap) => {
          // 이미 좋아요면 하트만 다시 날리고 요청은 보내지 않는다
          if (!comment.viewer.isLiked) {
            setLike({ isLiked: true, via: 'double_tap' });
          }
          heartFlight.fly({
            commentId: comment.id,
            body: bodyRef,
            tap,
            button: heartRef,
            onLand: popHeart,
          });
        }}
        onLongPress={hasActions ? openActions : undefined}
      />
      <HStack align="center" style={{ marginLeft: -ICON_COUNT_BUTTON_INK_INSET }}>
        <TodoCommentLikeButton
          comment={comment}
          heartRef={heartRef}
          popCount={popCount}
          onChange={(isLiked) => {
            setLike({ isLiked, via: 'button' });
            if (isLiked) {
              popHeart();
            }
          }}
        />
        <ReplyButton comment={comment} rowRef={rowRef} />
      </HStack>
    </>
  );
}

/** 모자라면 줄바꿈에 맡기고 폭을 재서 나누지 않아 첫 화면 뒤에 줄 수가 바뀌며 밀리지 않는다 */
function AuthorLine({ comment }: { comment: TodoComment }) {
  const { t } = useTranslation('todoComment');
  const formatUserName = useFormatUserName();
  const now = useMinuteNow();
  const dateFormatContext = useDateFormatContext();
  const { author } = comment;
  const timeLabel = compact([
    formatRelativeTimeLabel(comment.createdAt, now, dateFormatContext),
    comment.isEdited ? t('list.edited') : null,
  ]).join(' · ');

  return (
    <HStack wrap="wrap" gap={6} align="center" className="min-w-0 flex-1 gap-y-0">
      <Text size="b4" weight="bold" numberOfLines={1} className="max-w-full">
        {formatUserName(author?.name, 'stranger')}
      </Text>
      {author?.userTag != null && (
        <Text size="e1" color="muted" numberOfLines={1} className="min-w-0 shrink">
          {`#${author.userTag}`}
        </Text>
      )}
      {author?.isTodoOwner === true && (
        <Chip size="sm" variant="soft" color="accent" pointerEvents="none" className="shrink-0">
          <Chip.Label>{t('list.authorBadge')}</Chip.Label>
        </Chip>
      )}
      <Text size="e1" color="muted" numberOfLines={1} className="shrink-0 tabular-nums">
        {timeLabel}
      </Text>
    </HStack>
  );
}

function MoreButton(props: { testID: string; onPress: () => void }) {
  const { t } = useTranslation('todoComment');
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(MORE_ICON_SIZE);

  return (
    <IconButton
      {...props}
      // 이름 줄 높이를 늘리지 않고 누르는 자리만 44pt를 채운다
      className="min-h-6 min-w-8 items-end"
      hitSlop={getTouchTargetInset(MORE_BUTTON_HEIGHT)}
      accessibilityLabel={t('actions.more')}
      icon={<MoreIcon width={iconSize} height={iconSize} colorClassName="text-muted" />}
    />
  );
}

interface CommentTextProps extends CommentGestureOptions {
  ref: Ref<ComponentRef<typeof View>>;
  comment: TodoComment;
  /** 메뉴의 동작을 스크린리더는 동작 메뉴에서 같은 이름으로 고른다 */
  accessibilityActions: readonly NamedAccessibilityAction[];
}

function CommentText({
  ref,
  comment,
  accessibilityActions,
  onDoubleTap,
  onLongPress,
}: CommentTextProps) {
  const { t } = useTranslation('todoComment');
  const { trackEvent } = useTrack();
  const [isHintPending, completeHint] = useMyPendingCoachmark('comment-double-tap');
  const mention = comment.replyTo?.authorName;
  const gesture = useCommentGesture(comment.id, {
    onDoubleTap: (tap) => {
      if (isHintPending) {
        completeHint();
        trackEvent('todo_comment_hint_dismissed', { kind: 'double_tap', reason: 'used' });
      }
      onDoubleTap(tap);
    },
    onLongPress,
  });

  return (
    <GestureDetector gesture={gesture}>
      <Box
        ref={ref}
        collapsable={false}
        accessible
        accessibilityHint={t('actions.doubleTapToLike')}
        {...getAccessibilityActionProps(accessibilityActions)}
        testID={`todo-comment-body-${comment.id}`}
      >
        <Text size="b3">
          {mention != null && (
            <Text size="b3" weight="semibold" color="accent">{`@${mention} `}</Text>
          )}
          {comment.content}
        </Text>
      </Box>
    </GestureDetector>
  );
}

const DOUBLE_TAP_MAX_DELAY_MS = 300;
const LONG_PRESS_MIN_DURATION_MS = 450;

interface CommentGestureOptions {
  /** 본문 안에서 누른 자리 */
  onDoubleTap: (tap: HeartPoint) => void;
  /** 할 수 있는 일이 없는 댓글은 길게 눌러도 메뉴가 없다 */
  onLongPress: (() => void) | undefined;
}

function useCommentGesture(commentId: string, { onDoubleTap, onLongPress }: CommentGestureOptions) {
  const haptics = useHaptics();

  const handleDoubleTap = (tap: HeartPoint) => {
    haptics.impact('light');
    onDoubleTap(tap);
  };

  const doubleTap = useTapGesture({
    testID: `todo-comment-double-tap-${commentId}`,
    numberOfTaps: 2,
    maxDelay: DOUBLE_TAP_MAX_DELAY_MS,
    onActivate: ({ x, y }) => {
      'worklet';
      scheduleOnRN(handleDoubleTap, { x, y });
    },
  });
  const longPress = useLongPressGesture({
    minDuration: LONG_PRESS_MIN_DURATION_MS,
    enabled: onLongPress != null,
    onActivate: () => {
      'worklet';
      if (onLongPress != null) {
        scheduleOnRN(onLongPress);
      }
    },
  });

  return useExclusiveGestures(doubleTap, longPress);
}

function ReplyButton({ comment, rowRef }: ActiveCommentProps) {
  const { t } = useTranslation('todoComment');
  const formatUserName = useFormatUserName();
  const { trackEvent } = useTrack();
  const { reset } = useTodoCommentForm();
  const { reveal } = useTodoCommentReveal();

  if (!TodoCommentPolicy.canReplyToComment(comment)) {
    return null;
  }

  return (
    <PressableFeedback
      className="min-h-11 justify-center px-2"
      accessibilityRole="button"
      accessibilityLabel={t('actions.replyTo', {
        name: formatUserName(comment.author?.name, 'stranger'),
      })}
      testID={`todo-comment-reply-${comment.id}`}
      onPress={() => {
        reset(toReplyFormValues(comment));
        trackEvent('todo_comment_reply_started', {
          todo_id: comment.todoId,
          target: TodoCommentPolicy.isReply(comment) ? 'reply' : 'comment',
        });
        reveal(rowRef);
      }}
    >
      <Text size="e1" weight="semibold" color="muted">
        {t('actions.reply')}
      </Text>
    </PressableFeedback>
  );
}

/** 지웠거나 차단한 사람의 글. 답글이 남아 자리만 지킨다 */
function HiddenComment({ state }: { state: 'deleted' | 'blockedAuthor' }) {
  const { t } = useTranslation('todoComment');

  return (
    <Box className="min-h-9 justify-center pb-2">
      <Text size="b4" color="muted">
        {match(state)
          .with('deleted', () => t('list.deleted'))
          .with('blockedAuthor', () => t('list.blockedAuthor'))
          .exhaustive()}
      </Text>
    </Box>
  );
}

interface TodoCommentRowActionsProps {
  comment: TodoComment;
  actions: TodoCommentActions;
  /** 고른 일. 시트가 닫히기 시작한 뒤에 부르는 쪽이 한다 */
  onChange: (action: NamedAccessibilityAction) => void;
}

/** ⋯와 길게 누르기가 여는 댓글 메뉴. 맨 위에 어떤 댓글인지 보인다. 주소가 아니라 `useOpenSheet`로 열어 뒤 화면의 작성기가 그대로 남는다 */
function TodoCommentRowActions({ comment, actions, onChange }: TodoCommentRowActionsProps) {
  const formatUserName = useFormatUserName();
  const { edit, copy, remove, report, block } = actions;
  const hasSafeActions = edit != null || copy != null || report != null;
  const hasDangerActions = remove != null || block != null;

  return (
    <VStack gap={12}>
      <HStack gap={12} align="start">
        <TodoCommentAuthorAvatar author={comment.author} size="md" />
        <VStack flex={1} className="min-w-0">
          <Text size="b3" weight="bold" numberOfLines={1}>
            {formatUserName(comment.author?.name, 'stranger')}
          </Text>
          <Text size="b4" color="muted" numberOfLines={2}>
            {comment.content}
          </Text>
        </VStack>
      </HStack>

      <SettingsListGroup className="-mx-4 bg-transparent py-0">
        {edit != null && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={EditIcon} />}
            label={edit.label}
            hasArrow={false}
            testID="todo-comment-edit"
            onPress={() => onChange(edit)}
          />
        )}
        {copy != null && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={CopyIcon} />}
            label={copy.label}
            hasArrow={false}
            testID="todo-comment-copy"
            onPress={() => onChange(copy)}
          />
        )}
        {report != null && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={FlagIcon} />}
            label={report.label}
            hasArrow={false}
            testID="todo-comment-report"
            onPress={() => onChange(report)}
          />
        )}
        {hasSafeActions && hasDangerActions && <SettingsListGroup.Separator />}
        {remove != null && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={TrashIcon} tone="danger" />}
            label={remove.label}
            tone="danger"
            hasArrow={false}
            testID="todo-comment-delete"
            onPress={() => onChange(remove)}
          />
        )}
        {block != null && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={BlockIcon} tone="danger" />}
            label={block.label}
            tone="danger"
            hasArrow={false}
            testID="todo-comment-block"
            onPress={() => onChange(block)}
          />
        )}
      </SettingsListGroup>
    </VStack>
  );
}
TodoCommentRow.Actions = TodoCommentRowActions;
