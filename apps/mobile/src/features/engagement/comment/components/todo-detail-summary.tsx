import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { TodoFacts } from '@src/features/planning/todo/components/todo-facts';
import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import { TodoStamp } from '@src/features/planning/todo/components/todo-stamp';
import {
  SUB_TODO_THREAD,
  TODO_STAMP_GAP_PT,
  TODO_STAMP_SIZE_PT,
} from '@src/features/planning/todo/constants/todo-row.constants';
import { SubTodoPolicy } from '@src/features/planning/todo/domains/sub-todo.model';
import { useCloseTodoDetail } from '@src/features/planning/todo/hooks/use-close-todo-detail';
import { useTodoId } from '@src/features/planning/todo/hooks/use-todo-params';
import { useToggleTodoWithReviewMutationOptions } from '@src/features/planning/todo/hooks/use-toggle-todo-with-review-mutation-options';
import { useToggleSubTodoMutationOptions } from '@src/features/planning/todo/queries/sub-todo.mutations';
import {
  createSelectSubTodos,
  createSelectTitle,
  selectFriendOwner,
  selectNudgeTarget,
  selectViewCount,
} from '@src/features/planning/todo/queries/todo-details.queries';
import { useGetTodoDetailsQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { FriendTodoNudgeAction } from '@src/features/social/nudge/components/friend-todo-nudge-action';
import { ThanksSummaryRow } from '@src/features/social/nudge/components/thanks-summary-row';
import { useOpenTodoNudge } from '@src/features/social/nudge/hooks/use-open-todo-nudge';
import { selectCanThank } from '@src/features/social/nudge/queries/todo-nudge.queries';
import { NudgeAvailabilityPolicy } from '@src/shared/domains/nudge-availability.model';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { useLanguage } from '@src/shared/providers/language-provider';
import {
  Box,
  EyeIcon,
  getTextMetrics,
  HStack,
  Meter,
  QueryErrorBoundary,
  Result,
  Text,
  TextSkeleton,
  ThreadLineBranch,
  ThreadLineTrunk,
  VStack,
  TodoIllustration,
} from '@src/shared/ui';
import { getInkColor } from '@src/shared/utils/ink-color';
import { formatCompactCount } from '@src/shared/utils/number-format';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Skeleton } from 'heroui-native';
import { Suspense } from 'react';
import Svg, { G, Path } from 'react-native-svg';

/** 할 일 상세의 본문. 조각마다 상세에서 자기 몫만 읽어 하나가 바뀌면 그 조각만 다시 그린다 */
export function TodoDetailSummary() {
  return (
    <VStack>
      <FriendName />
      <Title />
      <TodoFacts />
      <SubTodoChecklist />
      <HStack gap={16} align="center" justify="between" className="min-h-11">
        <ViewCount />
        <NudgeButton />
      </HStack>
      <Thanks />
    </VStack>
  );
}

const TITLE_SIZE = 't3';

/** 받아야 있는지 아는 것(친구 이름, 시간·반복, 하위 할 일)은 자리를 잡지 않는다 */
function TodoDetailSummaryLoading() {
  const { fontScale } = useFontScale();
  const { lineHeight } = getTextMetrics(TITLE_SIZE, fontScale);
  const stampSize = TODO_STAMP_SIZE_PT.md;

  return (
    <VStack testID="todo-detail-card-loading">
      <HStack gap={TODO_STAMP_GAP_PT} align="start" className="pb-2">
        <Box className="justify-center" style={{ height: lineHeight }}>
          <Skeleton className="rounded-full" style={{ width: stampSize, height: stampSize }} />
        </Box>
        <TextSkeleton size={TITLE_SIZE} className="w-3/5" />
      </HStack>
      <TodoFacts.Loading />
      <HStack gap={4} align="center" className="min-h-11">
        <Skeleton className="size-4 rounded-full" />
        <TextSkeleton size="b4" className="w-4" />
      </HStack>
    </VStack>
  );
}
TodoDetailSummary.Loading = TodoDetailSummaryLoading;

/** 할 일을 고르지 않은 넓은 화면의 오른쪽 칸 */
function TodoDetailSummaryEmpty() {
  const { t } = useTranslation('todo');

  return (
    <Result
      icon={<TodoIllustration />}
      title={t('detail.emptyTitle')}
      description={t('detail.selectPrompt')}
    />
  );
}
TodoDetailSummary.Empty = TodoDetailSummaryEmpty;

/** 지워졌거나 더는 볼 수 없는 할 일(친구 끊김·차단 등). 알림·위젯이 예전 할 일을 열 때 보인다 */
function TodoDetailSummaryUnavailable() {
  const { t } = useTranslation(['todo', 'common']);
  const close = useCloseTodoDetail();

  return (
    <Result
      icon={<TodoIllustration />}
      testID="todo-unavailable"
      title={t('todo:detail.unavailableTitle')}
      description={t('todo:detail.unavailableDescription')}
      button={<Result.Button onPress={close}>{t('common:actions.goBack')}</Result.Button>}
    />
  );
}
TodoDetailSummary.Unavailable = TodoDetailSummaryUnavailable;

/** 친구의 할 일이면 누구 것인지 보인다 */
function FriendName() {
  const formatUserName = useFormatUserName();
  const [todoId] = useTodoId();
  const { data: friend } = useSuspenseQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    select: selectFriendOwner,
  });

  if (friend == null) {
    return null;
  }
  const name = formatUserName(friend.name, 'friend');

  return (
    <HStack gap={8} align="center" className="pb-3" testID="todo-detail-owner">
      <UserAvatar alt={name} className="size-7" profileImage={friend.profileImage} />
      <Text size="b4" weight="semibold" color="muted" numberOfLines={1} className="shrink">
        {name}
      </Text>
    </HStack>
  );
}

function Title() {
  const [todoId] = useTodoId();
  const todayKey = useTodayKey();
  const { fontScale } = useFontScale();
  const { data: title } = useSuspenseQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    select: createSelectTitle(todayKey),
  });
  const toggleTodo = useMutation(useToggleTodoWithReviewMutationOptions());

  const toggleCompleted = () =>
    toggleTodo.mutate({ todoId, body: { completed: !title.isCompleted }, date: title.listDate });

  return (
    <HStack gap={TODO_STAMP_GAP_PT} align="start" className="pb-2">
      {/* 제목이 여러 줄이어도 도장은 첫 줄 가운데에 있다 */}
      <Box
        className="justify-center"
        style={{ height: getTextMetrics(TITLE_SIZE, fontScale).lineHeight }}
      >
        <TodoRow.Checkbox
          testID="todo-detail-checkbox"
          color={title.color}
          priority={title.priority}
          accessibilityLabel={title.text}
          isSelected={title.isCompleted}
          isDisabled={toggleTodo.isPending}
          onSelectedChange={title.canEdit ? toggleCompleted : undefined}
        />
      </Box>
      <Text
        size={TITLE_SIZE}
        weight="bold"
        color={title.isCompleted ? 'muted' : 'default'}
        className="flex-1 shrink"
      >
        {title.text}
      </Text>
    </HStack>
  );
}

/** 실뭉치에서 풀려 나온 실에 하위 할 일이 매달린다. 끝낸 줄까지 실이 카테고리 색으로 물든다 */
function SubTodoChecklist() {
  const [todoId] = useTodoId();
  const todayKey = useTodayKey();
  const { data: checklist } = useSuspenseQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    select: createSelectSubTodos(todayKey),
  });
  const toggleSubTodo = useMutation(useToggleSubTodoMutationOptions());
  const { subTodos, color, listDate, canEdit } = checklist;

  if (!SubTodoPolicy.hasSubTodos(subTodos)) {
    return null;
  }
  const { completed, total } = SubTodoPolicy.getSubTodoStats(subTodos);
  const lastDoneIndex = subTodos.findLastIndex((subTodo) => subTodo.completed);

  return (
    <VStack className="pt-2">
      <Box className="pl-8">
        <ThreadLineTrunk
          x={SUB_TODO_THREAD.x}
          top={YARN_BALL.threadTopPt}
          color={color}
          isDone={completed > 0}
        />
        <YarnBall color={color} />
        <HStack gap={10} align="center" style={{ height: YARN_BALL.rowHeightPt }}>
          <Meter value={completed} maximum={total} size="md" color={color} className="flex-1" />
          <Text size="b4" weight="semibold" color="muted" className="tabular-nums">
            {completed}/{total}
          </Text>
        </HStack>
      </Box>
      {subTodos.map((subTodo, index) => {
        const canToggle =
          canEdit && !toggleSubTodo.isPending && !SubTodoPolicy.isOptimisticSubTodo(subTodo);

        return (
          <Box key={subTodo.id}>
            <ThreadLineBranch
              x={SUB_TODO_THREAD.x}
              toX={SUB_TODO_THREAD.toX}
              y={SUB_TODO_THREAD.y}
              color={color}
              isDone={subTodo.completed}
              hasMore={index < total - 1}
              hasDoneBelow={index < lastDoneIndex}
            />
            <TodoRow
              size="sm"
              className="pl-8"
              testID={`todo-detail-sub-todo-checkbox-${subTodo.id}`}
              accessibilityRole="checkbox"
              accessibilityLabel={subTodo.title}
              accessibilityState={{ checked: subTodo.completed, disabled: !canToggle }}
              left={<TodoStamp size="sm" isDone={subTodo.completed} color={color} />}
              contents={
                <TodoRow.Label size="sm" isCompleted={subTodo.completed}>
                  {subTodo.title}
                </TodoRow.Label>
              }
              onPress={
                canToggle
                  ? () =>
                      toggleSubTodo.mutate({
                        todoId,
                        subTodoId: subTodo.id,
                        isCompleted: !subTodo.completed,
                        date: listDate,
                      })
                  : undefined
              }
            />
          </Box>
        );
      })}
    </VStack>
  );
}

/** 실은 뭉치 아래 테두리보다 1pt 안에서 시작해 틈이 보이지 않는다 */
const YARN_BALL = { sizePt: 18, rowHeightPt: 28, threadTopPt: 22, strokeWidth: 2.8 } as const;
/** 40×40 칸에 그린 실 결. 가운데는 비운다 */
const YARN_STRANDS = [
  { d: 'M4 9Q20 1 36 9', opacity: 0.5 },
  { d: 'M1 14.5Q20 5 39 14.5', opacity: 0.34 },
  { d: 'M1 25.5Q20 35 39 25.5', opacity: 0.34 },
  { d: 'M4 31Q20 39 36 31', opacity: 0.5 },
] as const;

function YarnBall({ color }: { color: string }) {
  const { sizePt, rowHeightPt, strokeWidth } = YARN_BALL;
  const strandColor = getInkColor(color);

  return (
    <Box
      className="absolute overflow-hidden rounded-full"
      style={{
        width: sizePt,
        height: sizePt,
        left: SUB_TODO_THREAD.x - sizePt / 2,
        top: (rowHeightPt - sizePt) / 2,
        backgroundColor: color,
      }}
    >
      <Svg width={sizePt} height={sizePt} viewBox="0 0 40 40">
        <G rotation={-32} origin="20, 20">
          {YARN_STRANDS.map(({ d, opacity }) => (
            <Path
              key={d}
              d={d}
              fill="none"
              stroke={strandColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              opacity={opacity}
            />
          ))}
        </G>
      </Svg>
    </Box>
  );
}

const VIEW_ICON_SIZE = 18;

function ViewCount() {
  const { t } = useTranslation('todo');
  const { resolvedLanguage } = useLanguage();
  const fontScaledSize = useFontScaledSize();
  const [todoId] = useTodoId();
  const { data: viewCount } = useSuspenseQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    select: selectViewCount,
  });
  const iconSize = fontScaledSize(VIEW_ICON_SIZE);

  return (
    <HStack
      gap={4}
      align="center"
      accessible
      accessibilityLabel={t('detail.viewCount', { count: viewCount })}
    >
      <EyeIcon
        width={iconSize}
        height={iconSize}
        colorClassName="text-muted"
        faceColorClassName="text-accent-face-muted"
      />
      <Text size="b4" color="muted" className="tabular-nums">
        {formatCompactCount(viewCount, resolvedLanguage)}
      </Text>
    </HStack>
  );
}

function NudgeButton() {
  const formatUserName = useFormatUserName();
  const openTodoNudge = useOpenTodoNudge();
  const now = useMinuteNow();
  const [todoId] = useTodoId();
  const { data: nudge } = useSuspenseQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    select: selectNudgeTarget,
  });

  if (nudge == null) {
    return null;
  }

  return (
    <FriendTodoNudgeAction
      todo={nudge}
      state={NudgeAvailabilityPolicy.getState(nudge.nudgeAvailability, now)}
      onPress={() =>
        openTodoNudge({
          receiver: {
            id: nudge.owner.id,
            displayName: formatUserName(nudge.owner.name, 'friend'),
          },
          todo: { id: todoId, title: nudge.title },
        })
      }
    />
  );
}

function Thanks() {
  const [todoId] = useTodoId();
  const { data: canThank } = useSuspenseQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    select: selectCanThank,
  });
  const router = useRouter();
  const push = useNavigationTap(router.push);

  if (!canThank) {
    return null;
  }

  return (
    <QueryErrorBoundary resetKeys={[todoId]} fallback={ThanksSummaryRow.Error}>
      {/* 보낼 대상이 있는지 조회해야 보일지 아는 줄이라 로딩 때 자리를 잡지 않는다(ThanksSummaryRow 머리 주석) */}
      <Suspense fallback={null}>
        <ThanksSummaryRow
          todoId={todoId}
          onOpenThanks={() => push({ pathname: '/todo/[todoId]/thanks', params: { todoId } })}
        />
      </Suspense>
    </QueryErrorBoundary>
  );
}
