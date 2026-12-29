import type { TodoPriority } from '@aido/api/vocabulary';
import { ANIMATION } from '@src/shared/constants/animation';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  BellOffIcon,
  Box,
  Checkbox,
  ChecklistIcon,
  type DuotoneIcon,
  FlagFilledIcon,
  getFirstLineInset,
  getTextMetrics,
  getTouchTargetInset,
  HStack,
  LockIcon,
  Meter,
  RepeatIcon,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';
import { useId } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import {
  TODO_FIRST_LINE_HEIGHT_PT,
  TODO_STAMP_GAP_PT,
  TODO_STAMP_SIZE_PT,
} from '../constants/todo-row.constants';
import { SubTodoPolicy } from '../domains/sub-todo.model';
import type { TodoRepeat } from '../domains/todo-repeat.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import { TODO_PRIORITY_STYLE } from '../utils/todo-priority.view-model';
import { formatRepeatRuleLabel } from '../utils/todo-repeat-summary.view-model';
import { getScheduleSpokenLabel } from '../utils/todo-row.view-model';
import { TodoStamp } from './todo-stamp';

const META_ICON_SIZE = 14;

export const TODO_ROW_ACCESSIBILITY_ACTION = {
  toggleCompleted: 'toggleCompleted',
  comments: 'comments',
  nudge: 'nudge',
  more: 'more',
} as const;

/** md는 할 일, sm은 하위 할 일이다. 도장·제목·첫 줄 높이가 함께 바뀐다 */
type TodoRowSize = keyof typeof TODO_STAMP_SIZE_PT;

const TITLE_TEXT = {
  md: { size: 'b2', weight: 'semibold' },
  sm: { size: 'b3', weight: 'medium' },
} as const satisfies Record<TodoRowSize, Pick<ComponentProps<typeof Text>, 'size' | 'weight'>>;

interface TodoRowProps extends Omit<ComponentProps<typeof PressableFeedback>, 'children'> {
  left?: ReactNode;
  /** 제목 줄부터 아래로 쌓인다. 첫 조각이 제목이라 도장이 그 첫 줄에 맞는다 */
  contents: ReactNode;
  right?: ReactNode;
  size?: TodoRowSize;
  /** 방금 바뀐 줄에 빛이 번진다. 끄면 천천히 사라진다 */
  isHighlighted?: boolean;
}

interface TodoLabelProps extends Omit<
  ComponentProps<typeof Text>,
  'size' | 'weight' | 'color' | 'children'
> {
  isCompleted: boolean;
  size?: TodoRowSize;
  children: ReactNode;
}

interface TodoTitleLineProps {
  label: ReactNode;
  isPrivate: boolean;
}

interface TodoScheduleLineProps {
  repeat: TodoRepeat | null;
  isRepeating: boolean;
  /** 표시할 시간. 종일이면 null */
  timeLabel: string | null;
  /** 알림이 울리지 않아 시간 옆에 종 꺼짐을 그린다 */
  isReminderSilent?: boolean;
}

interface TodoProgressProps {
  value: number;
  total: number;
  /** 할 일의 카테고리 색 */
  color?: string;
}

/** 할 일 한 줄. 도장과 오른쪽 버튼은 제목 첫 줄에 맞고, 제목은 끝까지 줄을 바꾼다 */
export function TodoRow({
  left,
  contents,
  right,
  size = 'md',
  onPress,
  onLongPress,
  isHighlighted = false,
  isDisabled,
  className,
  ...pressableProps
}: TodoRowProps) {
  const { fontScale } = useFontScale();
  const firstLineHeight = TODO_FIRST_LINE_HEIGHT_PT[size];
  const { lineHeight } = getTextMetrics(TITLE_TEXT[size].size, fontScale);

  return (
    <PressableFeedback
      {...pressableProps}
      onPress={onPress}
      onLongPress={onLongPress}
      isDisabled={isDisabled || (onPress == null && onLongPress == null)}
      className={cn(isDisabled && 'opacity-50', className)}
    >
      {isHighlighted && <TodoRow.Highlight />}
      <HStack gap={TODO_STAMP_GAP_PT} align="start" style={{ minHeight: firstLineHeight }}>
        {left != null && (
          <Box className="justify-center" style={{ height: firstLineHeight }}>
            {left}
          </Box>
        )}
        <VStack
          flex={1}
          gap={2}
          className="pb-1.5"
          style={{ paddingTop: getFirstLineInset(firstLineHeight, lineHeight) }}
        >
          {contents}
        </VStack>
        {right != null && (
          <Box className="justify-center" style={{ minHeight: firstLineHeight }}>
            {right}
          </Box>
        )}
      </HStack>
    </PressableFeedback>
  );
}

function TodoRowPriority({
  priority,
  isCompleted = false,
}: {
  priority: TodoPriority;
  isCompleted?: boolean;
}) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  if (priority === 'NONE') {
    return null;
  }
  const style = TODO_PRIORITY_STYLE[priority];
  const color = isCompleted ? 'text-muted' : style.foreground;
  const iconSize = fontScaledSize(META_ICON_SIZE);
  return (
    <HStack gap={4} align="center" accessible accessibilityLabel={t(`priority.${priority}`)}>
      <FlagFilledIcon width={iconSize} height={iconSize} colorClassName={color} />
      <Text size="b4" weight="bold" className={color}>
        {style.code}
      </Text>
    </HStack>
  );
}
TodoRow.Priority = TodoRowPriority;

interface TodoRowCheckboxProps
  extends
    Omit<ComponentProps<typeof Checkbox>, 'children' | 'className'>,
    Pick<ComponentProps<typeof TodoStamp>, 'color' | 'priority' | 'size'> {}

/** 누르면 완료 도장이 찍히는 칸. 도장보다 넓게 눌린다 */
function TodoRowCheckbox({ color, priority, size = 'md', ...props }: TodoRowCheckboxProps) {
  const { isSelected, onSelectedChange, isDisabled } = props;
  const sizePt = TODO_STAMP_SIZE_PT[size];

  return (
    <Checkbox
      hitSlop={getTouchTargetInset(sizePt)}
      {...props}
      // 읽기만 하는 도장은 막힌 것이 아니라 내 할 일과 같은 색으로 보인다
      className={cn(onSelectedChange == null && 'disabled:opacity-100')}
      style={{ width: sizePt, height: sizePt }}
      isDisabled={isDisabled || onSelectedChange == null}
    >
      <TodoStamp
        isDone={isSelected === true}
        size={size}
        {...(color != null && { color })}
        {...(priority != null && { priority })}
      />
    </Checkbox>
  );
}
TodoRow.Checkbox = TodoRowCheckbox;

function TodoRowLabel({ isCompleted, size = 'md', children, ...props }: TodoLabelProps) {
  return (
    <Text {...TITLE_TEXT[size]} color={isCompleted ? 'muted' : 'default'} {...props}>
      {children}
    </Text>
  );
}
TodoRow.Label = TodoRowLabel;

function TodoRowTitleLine({ label, isPrivate }: TodoTitleLineProps) {
  const fontScaledSize = useFontScaledSize();
  const { fontScale } = useFontScale();

  return (
    <HStack gap={4} align="start">
      {label}
      {isPrivate && (
        <Box
          className="justify-center"
          style={{ height: getTextMetrics(TITLE_TEXT.md.size, fontScale).lineHeight }}
        >
          <LockIcon
            width={fontScaledSize(14)}
            height={fontScaledSize(14)}
            colorClassName="text-muted"
            faceColorClassName="text-accent-face-muted"
          />
        </Box>
      )}
    </HStack>
  );
}
TodoRow.TitleLine = TodoRowTitleLine;

/** 시간·알림 꺼짐·반복. 제목과 따로 읽히는 줄이라 스스로 이름을 가진다 */
function TodoRowScheduleLine(props: TodoScheduleLineProps) {
  const { i18n } = useTranslation('todo');
  const { isReminderSilent = false } = props;

  return (
    <HStack
      gap={8}
      align="center"
      className="flex-wrap"
      accessibilityLabel={getScheduleSpokenLabel({
        ...props,
        isReminderSilent,
        language: i18n.language,
      })}
    >
      <ScheduleMarks {...props} />
    </HStack>
  );
}
TodoRow.ScheduleLine = TodoRowScheduleLine;

interface TodoRowMetaLineProps extends Pick<
  TodoScheduleLineProps,
  'timeLabel' | 'isReminderSilent'
> {
  todo: Todo;
  /** 하위 할 일을 접었을 때만 끝낸 수를 적는다. 펼치면 줄마다 도장이 보인다 */
  isExpanded: boolean;
  /** 같은 줄 끝에 덧붙일 것(검색의 카테고리 이름) */
  children?: ReactNode;
}

/** 제목 아래 한 줄. 줄 전체의 이름(`getTodoRowLabel`)이 같은 내용을 말하므로 스스로 이름을 갖지 않는다 */
function TodoRowMetaLine({
  todo,
  timeLabel,
  isReminderSilent = false,
  isExpanded,
  children,
}: TodoRowMetaLineProps) {
  const { t } = useTranslation('todo');
  const { total, completed } = SubTodoPolicy.getSubTodoStats(todo.subTodos);

  return (
    <HStack gap={8} align="center" className="flex-wrap">
      <TodoRow.Priority priority={todo.priority} isCompleted={todo.completed} />
      <ScheduleMarks
        repeat={todo.repeat}
        isRepeating={TodoPolicy.isRecurringTodo(todo)}
        timeLabel={timeLabel}
        isReminderSilent={isReminderSilent}
      />
      {TodoPolicy.isPrivateTodo(todo) && <MetaMark Icon={LockIcon} label={t('list.privateOnly')} />}
      {SubTodoPolicy.hasSubTodos(todo.subTodos) && !isExpanded && (
        <TodoRow.SubTodoCount completed={completed} total={total} />
      )}
      {children}
    </HStack>
  );
}
TodoRow.MetaLine = TodoRowMetaLine;

interface TodoRowSubTodoCountProps {
  completed: number;
  total: number;
}

/** 하위 할 일 가운데 끝낸 수 */
function TodoRowSubTodoCount({ completed, total }: TodoRowSubTodoCountProps) {
  return <MetaMark Icon={ChecklistIcon} label={`${completed}/${total}`} />;
}
TodoRow.SubTodoCount = TodoRowSubTodoCount;

function TodoRowProgress({ value, total, ...props }: TodoProgressProps) {
  return (
    <HStack gap={6} align="center">
      <Meter
        value={value}
        maximum={total}
        {...props}
        className="w-10"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <Text size="e1" color="muted">
        {value}/{total}
      </Text>
    </HStack>
  );
}
TodoRow.Progress = TodoRowProgress;

interface TodoRowLoadingProps {
  size?: TodoRowSize;
}

function TodoRowLoading({ size = 'md' }: TodoRowLoadingProps) {
  const stampSize = TODO_STAMP_SIZE_PT[size];

  return (
    <TodoRow
      size={size}
      left={<Skeleton className="rounded-full" style={{ width: stampSize, height: stampSize }} />}
      contents={<TextSkeleton size={TITLE_TEXT[size].size} className="w-3/4" />}
    />
  );
}
TodoRow.Loading = TodoRowLoading;

/** 이름 없이 보이기만 하는 시간·알림 꺼짐·반복 표시 */
function ScheduleMarks({
  repeat,
  isRepeating,
  timeLabel,
  isReminderSilent = false,
}: TodoScheduleLineProps) {
  const { i18n } = useTranslation('todo');

  return (
    <>
      {timeLabel != null && <MetaMark label={timeLabel} />}
      {timeLabel != null && isReminderSilent && <MetaMark Icon={BellOffIcon} />}
      {isRepeating && (
        <MetaMark Icon={RepeatIcon} label={formatRepeatRuleLabel(repeat, i18n.language)} />
      )}
    </>
  );
}

function MetaMark({ Icon, label }: { Icon?: DuotoneIcon; label?: string }) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(META_ICON_SIZE);

  return (
    <HStack gap={4} align="center" className="shrink">
      {Icon != null && (
        <Icon
          width={iconSize}
          height={iconSize}
          colorClassName="text-muted"
          faceColorClassName="text-accent-face-muted"
        />
      )}
      {label != null && (
        <Text size="b4" color="muted" className="shrink tabular-nums">
          {label}
        </Text>
      )}
    </HStack>
  );
}

/** 방금 생기거나 바뀐 할 일 줄에 스며드는 빛. 체크박스가 가장자리에 붙어 있어 양 끝을 옅게 풀어 상자로 보이지 않게 한다 */
function TodoRowHighlight() {
  const gradientId = useId();
  const color = useResolvedColor('text-accent');

  return (
    <Animated.View
      entering={FadeIn.duration(ANIMATION.durationMs.slow).easing(Easing.out(Easing.cubic))}
      exiting={FadeOut.duration(ANIMATION.durationMs.emphasis).easing(Easing.inOut(Easing.quad))}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      testID="todo-row-highlight"
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset={0} stopColor={color} stopOpacity={0} />
            <Stop offset={0.2} stopColor={color} stopOpacity={0.14} />
            <Stop offset={0.5} stopColor={color} stopOpacity={0.1} />
            <Stop offset={1} stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
      </Svg>
    </Animated.View>
  );
}
TodoRow.Highlight = TodoRowHighlight;
