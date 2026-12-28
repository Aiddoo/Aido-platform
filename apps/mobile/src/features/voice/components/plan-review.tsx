import { ACTION_PLAN_LIMITS } from '@aido/api/vocabulary';
import { zodResolver } from '@hookform/resolvers/zod';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { SubTodoTitlesInput } from '@src/features/planning/todo/components/sub-todo-titles-input';
import { TodoComposerBar } from '@src/features/planning/todo/components/todo-composer-bar';
import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import {
  TodoScheduleChips,
  type TodoScheduleChipsValue,
} from '@src/features/planning/todo/components/todo-schedule-chips';
import { TodoScheduleSummary } from '@src/features/planning/todo/components/todo-schedule-summary';
import { TodoStamp } from '@src/features/planning/todo/components/todo-stamp';
import { TodoTitleInput } from '@src/features/planning/todo/components/todo-title-input';
import {
  SUB_TODO_THREAD,
  TODO_FIRST_LINE_HEIGHT_PT,
  TODO_STAMP_GAP_PT,
} from '@src/features/planning/todo/constants/todo-row.constants';
import { createSubTodoTitles } from '@src/features/planning/todo/domains/sub-todo.model';
import { TodoSchedulePolicy } from '@src/features/planning/todo/domains/todo-schedule.model';
import {
  getVisibility,
  isPrivateVisibility,
} from '@src/features/planning/todo/domains/todo-visibility.model';
import { useFormatChosenReminder } from '@src/features/planning/todo/hooks/use-format-chosen-reminder';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  AiIcon,
  Box,
  Button,
  EditIcon,
  HintPopoverContent,
  HStack,
  InfoIcon,
  KeyboardBottomSheet,
  QueryErrorBoundary,
  QueryErrorFallback,
  Text,
  TextSkeleton,
  ThreadLineBranch,
  ThreadLineTrunk,
  useOpenKeyboardSheet,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Popover, PressableFeedback, Separator } from 'heroui-native';
import { type ComponentProps, useLayoutEffect, useRef, useState } from 'react';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';
import { match } from 'ts-pattern';

import { getPlannedCategoryId, PlannedActionPolicy } from '../domains/planned-action.model';
import {
  planTodoEditFormSchema,
  type PlanTodoFormValues,
} from '../schemas/plan-review-form.schema';
import { getPlanActionGroups } from '../utils/plan-action-group.view-model';
import { getPlanHeadline } from '../utils/plan-headline.view-model';

const LOADING_ROW_COUNT = 3;
const DUPLICATE_ICON_SIZE = 13;
const GUIDE_AI_ICON_SIZE = 14;
const GUIDE_INFO_ICON_SIZE = 16;
const EDIT_ICON_SIZE = 16;

interface PlanReviewProps {
  /** 고르는 중인 카드 */
  value: readonly PlanTodoFormValues[];
  onChange: (todos: PlanTodoFormValues[]) => void;
  /** 카테고리를 정하지 않은 할 일이 들어갈 카테고리 */
  fallbackCategoryId: number;
  /** 한 번에 담을 수 있는 수를 넘어 빠진 할 일 */
  omittedTodoCount?: number;
}

/** AI가 찾은 할 일을 고르고 고친다. 스크롤과 버튼 자리는 쓰는 쪽이 정하고, 버튼은 `PlanReview.ApplyButton`이다 */
export function PlanReview({
  value,
  onChange,
  fallbackCategoryId,
  omittedTodoCount = 0,
}: PlanReviewProps) {
  const { t } = useTranslation('voicePlan');
  const changeTodo = useChangeTodo(value, onChange);

  return (
    <VStack gap={16}>
      <VStack gap={4}>
        <Text size="t3" weight="bold">
          {match(getPlanHeadline(value))
            .with({ kind: 'todos' }, ({ count }) => t('plan.title', { count }))
            .with({ kind: 'already-added' }, () => t('plan.titleAlreadyAdded'))
            .exhaustive()}
        </Text>
        <PlanReview.Guide />
        {omittedTodoCount > 0 && (
          <Text size="b4" color="muted">
            {t('plan.omitted', { count: omittedTodoCount })}
          </Text>
        )}
      </VStack>
      {getPlanActionGroups(value, fallbackCategoryId).map((group) => (
        <Box key={group.categoryId}>
          <PlanReview.CategoryHeader categoryId={group.categoryId} />
          {group.indexes.flatMap((index) =>
            value
              .slice(index, index + 1)
              .map((todo) => (
                <PlanReview.TodoItem
                  key={todo.actionId}
                  value={todo}
                  onChange={changeTodo}
                  fallbackCategoryId={fallbackCategoryId}
                />
              )),
          )}
        </Box>
      ))}
    </VStack>
  );
}

function useChangeTodo(
  value: PlanReviewProps['value'],
  onChange: PlanReviewProps['onChange'],
): (todo: PlanTodoFormValues) => void {
  // 고치는 시트를 연 사이 다른 카드가 바뀐다. 시트를 열 때가 아니라 지금 값에서 그 카드만 바꾼다
  const latestValueRef = useRef(value);
  useLayoutEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  return (changed) => {
    const todos = latestValueRef.current.map((todo) =>
      todo.actionId === changed.actionId ? changed : todo,
    );
    latestValueRef.current = todos;
    onChange(todos);
  };
}

interface PlanReviewApplyButtonProps extends Omit<ComponentProps<typeof Button>, 'children'> {
  value: PlanReviewProps['value'];
}

/** 고른 수로 문구를 정하고, 고른 것이 없으면 스스로 막는다 */
function PlanReviewApplyButton({ value, isDisabled, ...buttonProps }: PlanReviewApplyButtonProps) {
  const { t } = useTranslation('voicePlan');
  const selectedCount = value.filter(({ isSelected }) => isSelected).length;

  return (
    <Button
      isDisabled={isDisabled === true || selectedCount === 0}
      testID="plan-review-apply"
      {...buttonProps}
    >
      {selectedCount === 0 ? t('plan.applyNothing') : t('plan.apply', { count: selectedCount })}
    </Button>
  );
}
PlanReview.ApplyButton = PlanReviewApplyButton;

function PlanReviewLoading() {
  return (
    <VStack gap={16}>
      <VStack gap={4}>
        <TextSkeleton size="t3" className="w-2/3" />
        <TextSkeleton size="e2" className="w-1/2" />
      </VStack>
      <Box className="pl-1">
        {range(LOADING_ROW_COUNT).map((index) => (
          <TodoRow.Loading key={index} />
        ))}
      </Box>
    </VStack>
  );
}
PlanReview.Loading = PlanReviewLoading;

function PlanReviewGuide() {
  const { t } = useTranslation('voicePlan');
  const fontScaledSize = useFontScaledSize();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Popover isOpen={isOpen} onOpenChange={setIsOpen}>
      <Popover.Trigger asChild>
        <PressableFeedback
          onPress={() => setIsOpen(true)}
          className="self-start"
          accessibilityRole="button"
          accessibilityLabel={t('plan.guide.label')}
          testID="plan-review-guide"
        >
          <HStack gap={4} align="center">
            <AiIcon
              width={fontScaledSize(GUIDE_AI_ICON_SIZE)}
              height={fontScaledSize(GUIDE_AI_ICON_SIZE)}
              colorClassName="text-foreground"
            />
            <Text size="e2" color="muted" className="shrink">
              {t('plan.guide.label')}
            </Text>
            <InfoIcon
              width={fontScaledSize(GUIDE_INFO_ICON_SIZE)}
              height={fontScaledSize(GUIDE_INFO_ICON_SIZE)}
              colorClassName="text-muted"
              faceColorClassName="text-accent-face-muted"
            />
          </HStack>
        </PressableFeedback>
      </Popover.Trigger>
      <HintPopoverContent
        Icon={AiIcon}
        title={t('plan.guide.title')}
        placement="bottom"
        align="start"
      >
        <VStack gap={8}>
          <Text size="b4" color="muted">
            {t('plan.guide.description')}
          </Text>
          <Separator />
          <Text size="b4" color="muted">
            {t('plan.guide.note')}
          </Text>
        </VStack>
      </HintPopoverContent>
    </Popover>
  );
}
PlanReview.Guide = PlanReviewGuide;

function useFindCategory(categoryId: number) {
  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());

  return TodoCategoryPolicy.findCategory(categoriesResult.categories, categoryId);
}

/** 홈의 카테고리 머리와 같은 그림과 이름이다 */
function PlanReviewCategoryHeader({ categoryId }: { categoryId: number }) {
  const category = useFindCategory(categoryId);

  if (category == null) {
    return null;
  }
  return (
    <HStack
      accessible
      accessibilityRole="header"
      align="center"
      gap={8}
      style={{ minHeight: TODO_FIRST_LINE_HEIGHT_PT.md }}
    >
      <CategoryIcon icon={TodoCategoryPolicy.getIcon(category)} color={category.color} />
      <Text size="b1" weight="bold" numberOfLines={1} className="shrink">
        {category.name}
      </Text>
    </HStack>
  );
}
PlanReview.CategoryHeader = PlanReviewCategoryHeader;

interface PlanReviewTodoItemProps {
  value: PlanTodoFormValues;
  onChange: (todo: PlanTodoFormValues) => void;
  fallbackCategoryId: number;
}

function PlanReviewTodoItem({
  value: todo,
  onChange,
  fallbackCategoryId,
}: PlanReviewTodoItemProps) {
  const { t } = useTranslation('voicePlan');
  const openKeyboardSheet = useOpenKeyboardSheet();
  const fontScaledSize = useFontScaledSize();
  const formatReminder = useFormatChosenReminder();
  const category = useFindCategory(getPlannedCategoryId(todo.categoryId, fallbackCategoryId));

  const isDuplicate = PlannedActionPolicy.isDuplicateTodo(todo);
  const reminderLabel = formatReminder(todo);

  const handlePress = () =>
    openKeyboardSheet(({ isOpen, onOpenChange, close }) => (
      // 안쪽 조회는 칩마다 자기 경계가 받아 여기는 렌더 오류만 닿는다. 루트 overlay라 앱 경계까지 올리지 않는다
      <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
        <PlanTodoEditBottomSheet
          todo={todo}
          fallbackCategoryId={fallbackCategoryId}
          isOpen={isOpen}
          onOpenChange={onOpenChange}
          onConfirm={(edited) => {
            onChange(edited);
            close();
          }}
        />
      </QueryErrorBoundary>
    ));

  return (
    <Box className="pl-1">
      <Box>
        {todo.items.length > 0 && (
          <ThreadLineTrunk x={SUB_TODO_THREAD.x} top={SUB_TODO_THREAD.top} />
        )}
        <HStack gap={TODO_STAMP_GAP_PT} align="start">
          <Box className="justify-center" style={{ height: TODO_FIRST_LINE_HEIGHT_PT.md }}>
            <TodoRow.Checkbox
              accessibilityLabel={t('plan.select', { title: todo.title })}
              color={category?.color}
              isSelected={todo.isSelected}
              onSelectedChange={(isSelected) => onChange({ ...todo, isSelected })}
            />
          </Box>
          <TodoRow
            className="flex-1"
            accessibilityRole="button"
            accessibilityHint={t('plan.editHint')}
            onPress={handlePress}
            contents={
              <>
                <TodoRow.TitleLine
                  label={
                    <TodoRow.Label isCompleted={!todo.isSelected} className="flex-1">
                      {todo.title}
                    </TodoRow.Label>
                  }
                  isPrivate={isPrivateVisibility(todo.visibility)}
                />
                <HStack gap={8} align="center" wrap="wrap">
                  <TodoRow.Priority priority={todo.priority} />
                  <TodoScheduleSummary value={todo} size="b4" color="muted" className="shrink" />
                  {reminderLabel != null && (
                    <Text size="b4" color="muted" className="shrink">
                      {reminderLabel}
                    </Text>
                  )}
                </HStack>
                {isDuplicate && (
                  <HStack gap={4} align="center">
                    <InfoIcon
                      width={fontScaledSize(DUPLICATE_ICON_SIZE)}
                      height={fontScaledSize(DUPLICATE_ICON_SIZE)}
                      colorClassName="text-muted"
                      faceColorClassName="text-accent-face-muted"
                    />
                    <Text size="b4" color="muted" className="shrink">
                      {t('plan.duplicate')}
                    </Text>
                  </HStack>
                )}
              </>
            }
            right={
              <EditIcon
                width={fontScaledSize(EDIT_ICON_SIZE)}
                height={fontScaledSize(EDIT_ICON_SIZE)}
                colorClassName="text-foreground"
              />
            }
          />
        </HStack>
      </Box>
      {todo.items.map((item, itemIndex) => (
        <Box key={itemIndex}>
          <ThreadLineBranch
            x={SUB_TODO_THREAD.x}
            toX={SUB_TODO_THREAD.toX}
            y={SUB_TODO_THREAD.y}
            hasMore={itemIndex < todo.items.length - 1}
          />
          <TodoRow
            size="sm"
            className="pl-8"
            accessible={false}
            onPress={handlePress}
            left={<TodoStamp size="sm" isDone={false} />}
            contents={
              <TodoRow.Label size="sm" isCompleted={!todo.isSelected}>
                {item.title}
              </TodoRow.Label>
            }
          />
        </Box>
      ))}
    </Box>
  );
}
PlanReview.TodoItem = PlanReviewTodoItem;

interface PlanTodoEditBottomSheetProps {
  todo: PlanTodoFormValues;
  fallbackCategoryId: number;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onConfirm: (todo: PlanTodoFormValues) => void;
}

/** 카드 하나를 고치는 시트. 확인을 누르기 전에는 목록과 초안에 반영하지 않는다 */
function PlanTodoEditBottomSheet({
  todo,
  fallbackCategoryId,
  isOpen,
  onOpenChange,
  onConfirm,
}: PlanTodoEditBottomSheetProps) {
  const { t } = useTranslation('voicePlan');
  const form = useForm({
    resolver: zodResolver(planTodoEditFormSchema),
    defaultValues: { todo, subTodoTitles: todo.items.map(({ title }) => title) },
    mode: 'onChange',
  });
  const submitTodo = form.handleSubmit((values) =>
    onConfirm({
      ...values.todo,
      items: createSubTodoTitles(values.subTodoTitles).map((title) => ({ title })),
    }),
  );

  return (
    <KeyboardBottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      footer={
        <VStack gap={12}>
          <Watch
            control={form.control}
            name="todo"
            render={(editing) => (
              <PlanTodoScheduleChips
                value={editing}
                fallbackCategoryId={fallbackCategoryId}
                // 칩이 바꾼 칸은 그릴 때의 값이 아니라 지금 폼 값에 얹는다. 제목을 치는 중에 칩을 바꿔도 친 글자가 남는다
                onChange={(next, previous) =>
                  form.setValue('todo', withScheduleChips(form.getValues('todo'), previous, next), {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
              />
            )}
          />

          <FormState
            control={form.control}
            render={({ isValid }) => (
              <Button
                isDisabled={!isValid}
                onPress={() => submitTodo()}
                testID="plan-todo-edit-confirm"
              >
                {t('edit.confirm')}
              </Button>
            )}
          />
        </VStack>
      }
    >
      <Controller
        control={form.control}
        name="todo.title"
        render={({ field: { ref, value, onChange } }) => (
          <TodoTitleInput
            ref={ref}
            accessibilityLabel={t('edit.titleLabel')}
            value={value}
            onChange={onChange}
            maxLength={ACTION_PLAN_LIMITS.ACTION_TITLE_MAX_LENGTH}
            onSubmitEditing={() => submitTodo()}
          />
        )}
      />
      <Controller
        control={form.control}
        name="subTodoTitles"
        render={({ field: { value, onChange } }) => (
          <SubTodoTitlesInput
            value={value}
            onChange={onChange}
            onLeave={() => form.setFocus('todo.title')}
          />
        )}
      />
    </KeyboardBottomSheet>
  );
}

interface PlanTodoScheduleChipsProps {
  value: PlanTodoFormValues;
  /** 칩 값이 바뀌었다. 바뀐 칸만 옮길 수 있게 앞의 칩 값도 함께 준다 */
  onChange: (next: TodoScheduleChipsValue, previous: TodoScheduleChipsValue) => void;
  fallbackCategoryId: number;
}

// 하위 할 일은 제목 아래에 늘 보인다
const PLAN_TODO_MORE_OPTIONS = ['time', 'repeat', 'priority'] as const;

/** 할 일 작성과 같은 일정 칩. 계획 카드는 종일을 시각 null로, 정하지 않은 공개 범위·카테고리를 null로 둔다 */
function PlanTodoScheduleChips({
  value,
  onChange,
  fallbackCategoryId,
}: PlanTodoScheduleChipsProps) {
  const chips: TodoScheduleChipsValue = {
    startDate: value.startDate,
    endDate: value.endDate,
    scheduledTime: value.scheduledTime,
    isAllDay: value.scheduledTime == null,
    repeat: value.repeat,
    visibility: getVisibility(value.visibility),
    priority: value.priority,
    reminderMinutes: value.reminderMinutes,
    categoryId: getPlannedCategoryId(value.categoryId, fallbackCategoryId),
  };

  const field = { value: chips, onChange: (next: TodoScheduleChipsValue) => onChange(next, chips) };

  return (
    <TodoComposerBar
      chips={<TodoScheduleChips {...field} />}
      more={<TodoScheduleChips.More {...field} options={PLAN_TODO_MORE_OPTIONS} />}
    />
  );
}

// 칩이 바꾼 칸만 옮긴다. 정하지 않은 공개 범위·카테고리(null)는 직접 고르기 전까지 그대로 둔다
function withScheduleChips(
  todo: PlanTodoFormValues,
  previous: TodoScheduleChipsValue,
  next: TodoScheduleChipsValue,
): PlanTodoFormValues {
  return {
    ...todo,
    startDate: next.startDate,
    endDate: next.endDate,
    scheduledTime: TodoSchedulePolicy.findScheduledTime(next),
    repeat: next.repeat,
    priority: next.priority ?? todo.priority,
    reminderMinutes: next.reminderMinutes ?? null,
    visibility: next.visibility === previous.visibility ? todo.visibility : next.visibility,
    categoryId: next.categoryId === previous.categoryId ? todo.categoryId : next.categoryId,
  };
}
