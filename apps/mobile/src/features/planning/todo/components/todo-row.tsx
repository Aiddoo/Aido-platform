import type { TodoPriority } from '@aido/api/vocabulary';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  BellOffIcon,
  Box,
  Checkbox,
  ChecklistIcon,
  FlagFilledIcon,
  getTextMetrics,
  getTouchTargetInset,
  HStack,
  LockIcon,
  Meter,
  RepeatIcon,
  type StyledIcon,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

import { SubTodoPolicy } from '../domains/sub-todo.model';
import type { TodoRepeat } from '../domains/todo-repeat.model';
import { type Todo, TodoPolicy } from '../domains/todo.model';
import { TODO_PRIORITY_STYLE } from '../utils/todo-priority.view-model';
import { formatRepeatRuleLabel } from '../utils/todo-repeat-summary.view-model';
import {
  getFirstLineInset,
  TODO_FIRST_LINE_HEIGHT_PT,
  TODO_STAMP_GAP_PT,
  TODO_STAMP_SIZE_PT,
} from '../utils/todo-row.geometry';
import { getScheduleSpokenLabel } from '../utils/todo-row.view-model';
import { TodoRowHighlight } from './todo-row-highlight';
import { TodoStamp } from './todo-stamp';

const META_ICON_SIZE = 13;

export const TODO_ROW_ACCESSIBILITY_ACTION = {
  toggleCompleted: 'toggleCompleted',
  comments: 'comments',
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
  top: ReactNode;
  middle?: ReactNode;
  bottom?: ReactNode;
  right?: ReactNode;
  size?: TodoRowSize;
  /** 방금 바뀐 줄에 빛이 번진다. 끄면 천천히 사라진다 */
  isHighlighted?: boolean;
  children?: ReactNode;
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

type TodoProgressTone = 'surface' | 'onSky';

interface TodoProgressProps {
  value: number;
  total: number;
  /** 날씨 하늘처럼 늘 어두운 면 위에서는 onSky로 흰 막대·글자를 쓴다. */
  tone?: TodoProgressTone;
}

/** 할 일 한 줄. 도장과 오른쪽 버튼은 제목 첫 줄에 맞고, 제목은 끝까지 줄을 바꾼다 */
export function TodoRow({
  left,
  top,
  middle,
  bottom,
  right,
  size = 'md',
  onPress,
  onLongPress,
  isHighlighted = false,
  isDisabled,
  children,
  className,
  ...pressableProps
}: TodoRowProps) {
  const { fontScale } = useFontScale();
  const firstLineHeight = TODO_FIRST_LINE_HEIGHT_PT[size];
  const { lineHeight } = getTextMetrics(TITLE_TEXT[size].size, fontScale);

  return (
    <>
      <PressableFeedback
        {...pressableProps}
        onPress={onPress}
        onLongPress={onLongPress}
        isDisabled={isDisabled || (onPress == null && onLongPress == null)}
        className={cn(isDisabled && 'opacity-50', className)}
      >
        {isHighlighted && <TodoRowHighlight />}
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
            {top}
            {middle}
            {bottom}
          </VStack>
          {right != null && (
            <Box className="justify-center" style={{ minHeight: firstLineHeight }}>
              {right}
            </Box>
          )}
        </HStack>
      </PressableFeedback>
      {children}
    </>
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
    Pick<ComponentProps<typeof TodoStamp>, 'color' | 'priority' | 'size' | 'tone'> {}

/** 누르면 완료 도장이 찍히는 칸. 도장보다 넓게 눌린다 */
function TodoRowCheckbox({
  color,
  priority,
  size = 'md',
  tone,
  isSelected,
  onSelectedChange,
  isDisabled,
  ...props
}: TodoRowCheckboxProps) {
  const sizePt = TODO_STAMP_SIZE_PT[size];

  return (
    <Checkbox
      hitSlop={getTouchTargetInset(sizePt)}
      {...props}
      className="overflow-visible rounded-none border-0"
      style={{ width: sizePt, height: sizePt }}
      isSelected={isSelected}
      onSelectedChange={onSelectedChange}
      isDisabled={isDisabled || onSelectedChange == null}
    >
      <TodoStamp
        isDone={isSelected === true}
        color={color}
        priority={priority}
        size={size}
        tone={tone}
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
}

/** 제목 아래 한 줄. 줄 전체의 이름(`getTodoRowLabel`)이 같은 내용을 말하므로 스스로 이름을 갖지 않는다 */
function TodoRowMetaLine({ todo, timeLabel, isReminderSilent, isExpanded }: TodoRowMetaLineProps) {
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
        <MetaMark Icon={ChecklistIcon} label={`${completed}/${total}`} />
      )}
    </HStack>
  );
}
TodoRow.MetaLine = TodoRowMetaLine;

function TodoRowProgress({ value, total, tone = 'surface' }: TodoProgressProps) {
  return (
    <HStack gap={6} align="center">
      <Meter
        value={value}
        maximum={total}
        tone={tone}
        className="w-10"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <Text
        size="e1"
        color={tone === 'onSky' ? 'onSky' : 'muted'}
        className={cn(tone === 'onSky' && 'text-on-sky/60 tabular-nums')}
      >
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
      top={<TextSkeleton size={TITLE_TEXT[size].size} className="w-3/4" />}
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

function MetaMark({ Icon, label }: { Icon?: StyledIcon; label?: string }) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(META_ICON_SIZE);

  return (
    <HStack gap={4} align="center" className="shrink">
      {Icon != null && <Icon width={iconSize} height={iconSize} colorClassName="text-muted" />}
      {label != null && (
        <Text size="b4" color="muted" className="shrink tabular-nums">
          {label}
        </Text>
      )}
    </HStack>
  );
}
