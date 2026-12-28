import { useGetTimeFormatQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import type { DateKey } from '@src/shared/date/date-key';
import { useAccessibilityFocus } from '@src/shared/hooks/use-accessibility-focus';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { DRAG_PRESS_DELAY_MS } from '@src/shared/hooks/use-reorderable-list';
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
} from '@src/shared/ui';
import {
  getAccessibilityActionProps,
  type NamedAccessibilityAction,
} from '@src/shared/utils/accessibility-actions';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import { type Todo, TodoPolicy } from '../domains/todo.model';
import { useIsPushOff } from '../hooks/use-is-push-off';
import { useIsTodoHighlighted } from '../hooks/use-is-todo-highlighted';
import { useOpenFeedTodoDetail } from '../hooks/use-open-feed-todo-detail';
import { useRevealTodoRow } from '../hooks/use-todo-reveal';
import { useToggleTodoWithReviewMutationOptions } from '../hooks/use-toggle-todo-with-review-mutation-options';
import { getTodoRowLabel } from '../utils/todo-row.view-model';
import { formatTodoTime } from '../utils/todo-time.view-model';
import { SubTodoTrunk } from './sub-todo-trunk';
import { SubTodos } from './sub-todos';
import { TODO_ROW_ACCESSIBILITY_ACTION, TodoRow } from './todo-row';

const MORE_ICON_SIZE = 20;

export interface MyTodoRowProps {
  todo: Todo;
  /** 보고 있는 날짜. 여러 날 할 일은 시작일이 아니라 이 날짜 목록을 고친다 */
  date: DateKey;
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
  isExpanded,
  onExpandedChange,
  shouldTakeFocus = false,
  onLongPress,
  moveActions = [],
}: MyTodoRowProps) {
  const { t, i18n } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const dateFormatContext = useDateFormatContext();
  const { data: timeFormat } = useSuspenseQuery(useGetTimeFormatQueryOptions());
  const openDetailOnce = useNavigationTap(useOpenFeedTodoDetail());
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const isHighlighted = useIsTodoHighlighted(todo.id);
  const rowRef = useRevealTodoRow(isHighlighted);
  useAccessibilityFocus(rowRef, shouldTakeFocus);
  const isPushOff = useIsPushOff();
  const toggleTodo = useMutation(useToggleTodoWithReviewMutationOptions());

  const isOptimistic = TodoPolicy.isOptimisticTodo(todo);
  const timeLabel = formatTodoTime(todo, timeFormat, dateFormatContext);
  const isReminderSilent = TodoPolicy.isReminderSilent(todo, isPushOff);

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
      <Box testID={`todo-${todo.completed ? 'completed' : 'incomplete'}-${todo.id}`}>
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
                    faceColorClassName="text-accent-face-muted"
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
          delayLongPress={DRAG_PRESS_DELAY_MS}
          isDisabled={isOptimistic}
        />
      </Box>
      <HeightReveal isOpen={isExpanded}>
        <SubTodos todo={todo} date={date} />
      </HeightReveal>
    </>
  );
}
