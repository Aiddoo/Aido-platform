import {
  selectTimeFormat,
  useGetPreferenceQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import { ANIMATION } from '@src/shared/constants/animation';
import type { DateKey } from '@src/shared/date/date-key';
import { useAccessibilityFocus } from '@src/shared/hooks/use-accessibility-focus';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  ChatBubbleIcon,
  HeightReveal,
  HStack,
  ICON_COUNT_BUTTON_ICON_SIZE,
  IconButton,
  IconCountButton,
  MoreIcon,
  ThreadLine,
} from '@src/shared/ui';
import {
  getAccessibilityActionProps,
  type NamedAccessibilityAction,
} from '@src/shared/utils/accessibility-actions';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig } from 'react-native-reanimated';

import { type Todo, TodoPolicy } from '../domains/todo.model';
import { useIsTodoHighlighted } from '../hooks/use-is-todo-highlighted';
import { useOpenFeedTodoDetail } from '../hooks/use-open-feed-todo-detail';
import { useRevealTodoRow } from '../hooks/use-todo-reveal';
import { useToggleTodoWithReviewMutationOptions } from '../hooks/use-toggle-todo-with-review-mutation-options';
import { SUB_TODO_THREAD } from '../utils/todo-row.geometry';
import { getTodoRowLabel } from '../utils/todo-row.view-model';
import { formatTodoTime } from '../utils/todo-time.view-model';
import { SubTodos } from './sub-todos';
import { TODO_ROW_ACCESSIBILITY_ACTION, TodoRow } from './todo-row';

const MORE_ICON_SIZE = 20;

export interface MyTodoRowProps {
  todo: Todo;
  /** 보고 있는 날짜. 여러 날 할 일은 시작일이 아니라 이 날짜 목록을 고친다 */
  date: DateKey;
  /** 알림이 꺼진 기기. 시간 옆에 종 꺼짐을 그린다 */
  isPushOff: boolean;
  isExpanded: boolean;
  onExpandedChange: (todoId: number, isExpanded: boolean) => void;
  /** "더 보기"로 새로 보인 첫 줄이라 스크린리더 초점을 받는다 */
  shouldTakeFocus?: boolean;
  /** 아래 둘은 끌 수 있는 목록 안의 줄에만 온다. 끝낸 할 일 묶음의 줄에는 없다 */
  onLongPress?: () => void;
  moveActions?: NamedAccessibilityAction[];
}

/** 내 할 일 한 줄과 거기 매달린 하위 할 일. 줄을 누르면 펼치고, 댓글과 더 보기는 따로 누른다 */
export function MyTodoRow({
  todo,
  date,
  isPushOff,
  isExpanded,
  onExpandedChange,
  shouldTakeFocus = false,
  onLongPress,
  moveActions = [],
}: MyTodoRowProps) {
  const { t, i18n } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();
  const { data: timeFormat } = useSuspenseQuery({
    ...useGetPreferenceQueryOptions(),
    select: selectTimeFormat,
  });
  const openDetailOnce = useSingleTap(useOpenFeedTodoDetail());
  const router = useRouter();
  const push = useSingleTap(router.push);
  const isHighlighted = useIsTodoHighlighted(todo.id);
  const rowRef = useRevealTodoRow(isHighlighted);
  useAccessibilityFocus(rowRef, shouldTakeFocus);
  const toggleTodo = useMutation(useToggleTodoWithReviewMutationOptions());

  const isOptimistic = TodoPolicy.isOptimisticTodo(todo);
  const timeLabel = formatTodoTime(todo, timeFormat, dateFormatContext);
  const isReminderSilent = !todo.completed && (isPushOff || TodoPolicy.isReminderTurnedOff(todo));

  const openDetail = () => openDetailOnce(todo.id);

  const openActions = () =>
    push({ pathname: '/todo/[todoId]/actions', params: { todoId: todo.id, date } });

  const toggleCompleted = () =>
    toggleTodo.mutate({ todoId: todo.id, body: { completed: !todo.completed }, date });

  /** 행이 하나의 접근성 요소로 읽히므로 안쪽 체크박스·댓글·더보기를 VoiceOver/TalkBack 동작으로 제공한다. */
  const accessibilityActions = [
    {
      name: TODO_ROW_ACCESSIBILITY_ACTION.toggleCompleted,
      label: t(todo.completed ? 'actions.uncomplete' : 'actions.complete'),
      onAction: toggleCompleted,
    },
    {
      name: TODO_ROW_ACCESSIBILITY_ACTION.comments,
      label: t('detail.open'),
      onAction: openDetail,
    },
    { name: TODO_ROW_ACCESSIBILITY_ACTION.more, label: t('actions.more'), onAction: openActions },
    ...moveActions,
  ];

  return (
    <>
      <Box>
        <SubTodoTrunk isVisible={isExpanded} todo={todo} />
        <TodoRow
          ref={rowRef}
          testID={`todo-row-${todo.id}`}
          accessibilityLabel={getTodoRowLabel(todo, {
            timeLabel,
            isReminderSilent,
            language: i18n.language,
          })}
          accessibilityState={{ expanded: isExpanded, disabled: isOptimistic }}
          {...getAccessibilityActionProps(isOptimistic ? [] : accessibilityActions)}
          isHighlighted={isHighlighted}
          left={
            <TodoRow.Checkbox
              testID={`todo-checkbox-${todo.id}`}
              priority={todo.priority}
              color={todo.category.color}
              accessibilityLabel={todo.title}
              isSelected={todo.completed}
              onSelectedChange={isOptimistic ? undefined : toggleCompleted}
              isDisabled={toggleTodo.isPending}
            />
          }
          contents={
            <>
              <TodoRow.Label isCompleted={todo.completed}>{todo.title}</TodoRow.Label>
              <TodoRow.MetaLine
                todo={todo}
                timeLabel={timeLabel}
                isReminderSilent={isReminderSilent}
                isExpanded={isExpanded}
              />
            </>
          }
          right={
            <HStack align="center">
              <IconCountButton
                icon={
                  <ChatBubbleIcon
                    width={ICON_COUNT_BUTTON_ICON_SIZE}
                    height={ICON_COUNT_BUTTON_ICON_SIZE}
                    colorClassName="text-muted"
                  />
                }
                count={todo.commentCount}
                onPress={isOptimistic ? undefined : openDetail}
                accessibilityRole="button"
                accessibilityLabel={t('detail.open')}
              />
              <IconButton
                accessibilityLabel={t('actions.more')}
                icon={
                  <MoreIcon
                    width={fontScaledSize(MORE_ICON_SIZE)}
                    height={fontScaledSize(MORE_ICON_SIZE)}
                    colorClassName="text-muted"
                  />
                }
                onPress={isOptimistic ? undefined : openActions}
                testID={`todo-more-${todo.id}`}
              />
            </HStack>
          }
          onPress={() => onExpandedChange(todo.id, !isExpanded)}
          onLongPress={onLongPress}
          isDisabled={isOptimistic}
        />
      </Box>
      <HeightReveal isOpen={isExpanded}>
        <SubTodos todo={todo} date={date} />
      </HeightReveal>
    </>
  );
}

/** 실이 하위 줄의 높이와 함께 옅어지고 짙어진다. 처음부터 펼친 줄은 움직임 없이 그린다 */
const TRUNK_FADE = {
  full: {
    entering: FadeIn.duration(ANIMATION.durationMs.normal),
    exiting: FadeOut.duration(ANIMATION.durationMs.normal),
  },
  light: {},
  still: {},
} as const satisfies Record<
  EffectLevel,
  Pick<ComponentProps<typeof Animated.View>, 'entering' | 'exiting'>
>;

/** 부모 도장에서 하위 할 일로 내려가는 실. 하위 할 일을 하나라도 끝내면 카테고리 색으로 물든다 */
function SubTodoTrunk({ todo, isVisible }: { todo: Todo; isVisible: boolean }) {
  const effectLevel = useEffectLevel();

  return (
    <LayoutAnimationConfig skipEntering>
      {isVisible && (
        <Animated.View
          {...TRUNK_FADE[effectLevel]}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        >
          <ThreadLine.Trunk
            x={SUB_TODO_THREAD.x}
            top={SUB_TODO_THREAD.top}
            color={todo.category.color}
            isDone={todo.subTodos.some((subTodo) => subTodo.completed)}
          />
        </Animated.View>
      )}
    </LayoutAnimationConfig>
  );
}
