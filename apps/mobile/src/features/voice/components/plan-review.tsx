import { ACTION_PLAN_LIMITS } from '@aido/api/vocabulary';
import { zodResolver } from '@hookform/resolvers/zod';
import { CategoryHeaderPill } from '@src/features/planning/category/components/category-header-pill';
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
import { TodoTitleInput } from '@src/features/planning/todo/components/todo-title-input';
import { createSubTodoTitles } from '@src/features/planning/todo/domains/sub-todo.model';
import { TodoSchedulePolicy } from '@src/features/planning/todo/domains/todo-schedule.model';
import {
  getVisibility,
  isPrivateVisibility,
} from '@src/features/planning/todo/domains/todo-visibility.model';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  AiFilledIcon,
  Button,
  Checkbox,
  EditIcon,
  HintPopoverContent,
  HStack,
  InfoIcon,
  KeyboardBottomSheet,
  QueryErrorBoundary,
  QueryErrorFallback,
  Text,
  TextSkeleton,
  useOpenKeyboardSheet,
  VStack,
} from '@src/shared/ui';
import { getTouchTargetInset } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Popover, PressableFeedback, Separator, Skeleton } from 'heroui-native';
import { type ComponentProps, useLayoutEffect, useRef, useState } from 'react';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';
import { match } from 'ts-pattern';

import type { SelectablePlannedAction } from '../domains/plan-review-draft.model';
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
/** 체크와 카드 사이 간격. 체크의 터치 여백(10)보다 넓어 두 누름 영역이 겹치지 않는다 */
const SELECT_GAP = 12;
const SELECT_CHECKBOX_SIZE = 24;
const SELECT_HIT_SLOP = getTouchTargetInset(SELECT_CHECKBOX_SIZE);
/** 고르지 않은 카드의 글자. 흐려도 바탕 위에서 4.5:1 이상이라 읽힌다 */
const UNSELECTED_TITLE_CLASS_NAME = 'text-muted';

type PlanMemoFormValues = Extract<SelectablePlannedAction, { type: 'create-memo' }>;

interface PlanReviewProps {
  /** 고르는 중인 카드 */
  value: readonly SelectablePlannedAction[];
  onChange: (actions: SelectablePlannedAction[]) => void;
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
  const changeAction = useChangeAction(value, onChange);

  return (
    <VStack gap={16}>
      <VStack gap={4}>
        <Text size="t3" weight="bold">
          {match(getPlanHeadline(value))
            .with({ kind: 'todos' }, ({ count }) => t('plan.title', { count }))
            .with({ kind: 'memo' }, () => t('plan.titleMemoOnly'))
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
        <VStack key={group.categoryId ?? 'memo'} gap={8}>
          {group.categoryId != null && <PlanReview.CategoryHeader categoryId={group.categoryId} />}
          {group.indexes.flatMap((index) =>
            value.slice(index, index + 1).map((action) =>
              match(action)
                .with({ type: 'create-todo' }, (todo) => (
                  <PlanReview.TodoItem
                    key={todo.actionId}
                    value={todo}
                    onChange={changeAction}
                    fallbackCategoryId={fallbackCategoryId}
                  />
                ))
                .with({ type: 'create-memo' }, (memo) => (
                  <PlanReview.MemoItem key={memo.actionId} value={memo} onChange={changeAction} />
                ))
                .exhaustive(),
            ),
          )}
        </VStack>
      ))}
    </VStack>
  );
}

function useChangeAction(
  value: PlanReviewProps['value'],
  onChange: PlanReviewProps['onChange'],
): (action: SelectablePlannedAction) => void {
  // 고치는 시트를 연 사이 다른 카드가 바뀐다. 시트를 열 때가 아니라 지금 값에서 그 카드만 바꾼다
  const latestValueRef = useRef(value);
  useLayoutEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  return (changed) => {
    const actions = latestValueRef.current.map((action) =>
      action.actionId === changed.actionId ? changed : action,
    );
    latestValueRef.current = actions;
    onChange(actions);
  };
}

interface PlanReviewApplyButtonProps extends Omit<ComponentProps<typeof Button>, 'children'> {
  value: PlanReviewProps['value'];
}

/** 고른 수로 문구를 정하고, 고른 것이 없으면 스스로 막는다 */
function PlanReviewApplyButton({ value, isDisabled, ...buttonProps }: PlanReviewApplyButtonProps) {
  const { t } = useTranslation('voicePlan');
  const selected = value.filter((action) => action.isSelected);
  const todoCount = selected.filter((action) => PlannedActionPolicy.isTodoAction(action)).length;

  return (
    <Button
      isDisabled={isDisabled === true || selected.length === 0}
      testID="plan-review-apply"
      {...buttonProps}
    >
      {match({ selectedCount: selected.length, todoCount })
        .with({ selectedCount: 0 }, () => t('plan.applyNothing'))
        .with({ todoCount: 0 }, () => t('plan.applyMemo'))
        .otherwise(() => t('plan.apply', { count: todoCount }))}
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
      <VStack gap={8}>
        {range(LOADING_ROW_COUNT).map((index) => (
          <HStack key={index} gap={SELECT_GAP} align="center" className="min-h-12">
            <Skeleton className="size-6 rounded-full" />
            <TextSkeleton size="b3" className="w-3/4" />
          </HStack>
        ))}
      </VStack>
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
            <AiFilledIcon
              width={fontScaledSize(GUIDE_AI_ICON_SIZE)}
              height={fontScaledSize(GUIDE_AI_ICON_SIZE)}
              colorClassName="text-accent-soft-foreground"
            />
            <Text size="e2" color="muted" className="shrink">
              {t('plan.guide.label')}
            </Text>
            <InfoIcon
              width={fontScaledSize(GUIDE_INFO_ICON_SIZE)}
              height={fontScaledSize(GUIDE_INFO_ICON_SIZE)}
              colorClassName="text-muted"
            />
          </HStack>
        </PressableFeedback>
      </Popover.Trigger>
      <HintPopoverContent
        Icon={AiFilledIcon}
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

function PlanReviewCategoryHeader({ categoryId }: { categoryId: number }) {
  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const category = TodoCategoryPolicy.findCategory(categoriesResult.categories, categoryId);

  if (category == null) {
    return null;
  }
  return <CategoryHeaderPill label={category.name} color={category.color} className="self-start" />;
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

  const isDuplicate = PlannedActionPolicy.isDuplicateAction(todo);
  const unselectedClassName = !todo.isSelected && UNSELECTED_TITLE_CLASS_NAME;

  const handlePress = () =>
    openKeyboardSheet(({ isOpen, onOpenChange }) => (
      // 안쪽 조회는 칩마다 자기 경계가 받아 여기는 렌더 오류만 닿는다. 루트 overlay라 앱 경계까지 올리지 않는다
      <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
        <PlanTodoEditBottomSheet
          todo={todo}
          fallbackCategoryId={fallbackCategoryId}
          isOpen={isOpen}
          onOpenChange={onOpenChange}
          onConfirm={(edited) => {
            onChange(edited);
            onOpenChange(false);
          }}
        />
      </QueryErrorBoundary>
    ));

  return (
    <HStack gap={SELECT_GAP} align="center">
      <Checkbox
        accessibilityLabel={t('plan.select', { title: todo.title })}
        hitSlop={SELECT_HIT_SLOP}
        isSelected={todo.isSelected}
        onSelectedChange={(isSelected) => onChange({ ...todo, isSelected })}
      />
      <PressableFeedback
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityHint={t('plan.editHint')}
        className="min-h-12 flex-1 justify-center rounded-3xl py-2"
      >
        <HStack gap={12} align="center">
          <VStack flex={1} gap={2}>
            <TodoRow.TitleLine
              label={
                <TodoRow.Label isCompleted={false} className={cn('flex-1', unselectedClassName)}>
                  {todo.title}
                </TodoRow.Label>
              }
              isPrivate={isPrivateVisibility(todo.visibility)}
            />
            <TodoScheduleSummary value={todo} size="e1" color="muted" />
            {isDuplicate && (
              <HStack gap={4} align="center">
                <InfoIcon
                  width={fontScaledSize(DUPLICATE_ICON_SIZE)}
                  height={fontScaledSize(DUPLICATE_ICON_SIZE)}
                  colorClassName="text-muted"
                />
                <Text size="e1" color="muted" className="shrink">
                  {t('plan.duplicate')}
                </Text>
              </HStack>
            )}
            {todo.items.length > 0 && (
              <VStack gap={2} className="mt-1 border-l border-separator pl-3">
                {todo.items.map((item, itemIndex) => (
                  <Text key={itemIndex} size="b4" color="muted" className={cn(unselectedClassName)}>
                    {item.title}
                  </Text>
                ))}
              </VStack>
            )}
          </VStack>
          <EditIcon
            width={fontScaledSize(EDIT_ICON_SIZE)}
            height={fontScaledSize(EDIT_ICON_SIZE)}
            colorClassName="text-accent-soft-foreground"
          />
        </HStack>
        <PressableFeedback.Highlight className="rounded-3xl" />
      </PressableFeedback>
    </HStack>
  );
}
PlanReview.TodoItem = PlanReviewTodoItem;

interface PlanReviewMemoItemProps {
  value: PlanMemoFormValues;
  onChange: (memo: PlanMemoFormValues) => void;
}

function PlanReviewMemoItem({ value: memo, onChange }: PlanReviewMemoItemProps) {
  const { t } = useTranslation('voicePlan');
  const label = memo.title === '' ? memo.content : memo.title;

  return (
    <HStack gap={SELECT_GAP} align="center">
      <Checkbox
        accessibilityLabel={t('plan.select', { title: label })}
        hitSlop={SELECT_HIT_SLOP}
        isSelected={memo.isSelected}
        onSelectedChange={(isSelected) => onChange({ ...memo, isSelected })}
      />
      <VStack flex={1} gap={2} className="py-2">
        <TodoRow.Label
          isCompleted={false}
          numberOfLines={1}
          className={cn(!memo.isSelected && UNSELECTED_TITLE_CLASS_NAME)}
        >
          {label}
        </TodoRow.Label>
        <Text size="e1" color="muted">
          {t('plan.memoCaption')}
        </Text>
      </VStack>
    </HStack>
  );
}
PlanReview.MemoItem = PlanReviewMemoItem;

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
            autoFocus={false}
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

// 계획에는 우선순위가 없고 하위 할 일은 제목 아래에 늘 보인다
const PLAN_TODO_MORE_OPTIONS = ['time', 'repeat'] as const;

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
    visibility: next.visibility === previous.visibility ? todo.visibility : next.visibility,
    categoryId: next.categoryId === previous.categoryId ? todo.categoryId : next.categoryId,
  };
}
