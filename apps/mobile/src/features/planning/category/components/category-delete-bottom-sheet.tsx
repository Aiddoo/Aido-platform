import { CATEGORY_TODO_HANDLINGS, type CategoryTodoHandling } from '@aido/api/vocabulary';
import { useTrack, useTrackView } from '@src/shared/analytics';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useRetainedValue } from '@src/shared/hooks/use-retained-value';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  BottomSheet,
  Button,
  ButtonGroup,
  ChoiceOption,
  ConfirmBottomSheet,
  H4,
  ListRow,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Text,
  TextSkeleton,
  useOpenSheet,
  useSheetRoute,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation, useSuspenseQueries, useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback, RadioGroup, Skeleton } from 'heroui-native';
import { type ComponentProps, Suspense, useEffect, useState } from 'react';
import { match } from 'ts-pattern';

import type { TodoCategoryWithCount } from '../domains/todo-categories.model';
import {
  TodoCategoryDeletionPolicy,
  type TodoCategoryDeletionPreview,
} from '../domains/todo-category-deletion.model';
import { type TodoCategory, TodoCategoryPolicy } from '../domains/todo-category.model';
import { useTodoCategoryId } from '../hooks/use-todo-category-params';
import { useDeleteTodoCategoryMutationOptions } from '../queries/todo-category.mutations';
import {
  useGetTodoCategoriesQueryOptions,
  useGetTodoCategoryDeletionPreviewQueryOptions,
} from '../queries/todo-category.queries';
import { getCategoryIcon } from '../utils/category-icon.view-model';
import { toTodoCountBucket } from '../utils/todo-category-analytics';
import { CategoryIcon } from './category-icon';
import { CategoryPicker } from './category-picker';

// 누를 때 미리 받은 미리보기는 대개 이 안에 와서, 확인만 받고 끝날 카테고리에 빈 시트가 잠깐 비치지 않는다
const LOADING_SHEET_DELAY_MS = 300;

/** 옮기거나 지울 할 일·반복이 없거나 마지막 카테고리면 고르는 시트 대신 확인 시트를 띄운다 */
export function CategoryDeleteBottomSheet() {
  const sheet = useSheetRoute('/settings/category-settings');
  const [categoryId] = useTodoCategoryId();
  const [{ data: categoriesResult }, { data: preview }] = useSuspenseQueries({
    queries: [
      useGetTodoCategoriesQueryOptions(),
      useGetTodoCategoryDeletionPreviewQueryOptions({ categoryId }),
    ],
  });
  // 지운 뒤 목록을 다시 받아도 닫히는 동안 내용을 그대로 둔다
  const category = useRetainedValue(
    TodoCategoryPolicy.findCategory(categoriesResult.categories, categoryId),
  );

  useEffect(() => {
    if (category == null) {
      sheet.close();
    }
  }, [category, sheet]);

  if (category == null) {
    return null;
  }

  if (!TodoCategoryDeletionPolicy.shouldChooseTodoHandling(preview)) {
    return (
      <CategoryDeleteConfirmBottomSheet
        category={category}
        preview={preview}
        isOpen={sheet.isOpen}
        onOpenChange={sheet.onOpenChange}
        onFinish={() => sheet.close()}
      />
    );
  }

  return (
    <TodoHandlingBottomSheet
      category={category}
      preview={preview}
      isOpen={sheet.isOpen}
      onOpenChange={sheet.onOpenChange}
      onClose={() => sheet.close()}
    />
  );
}

/** 미리보기가 늦으면 투명한 route가 아무것도 없이 화면을 막지 않게 같은 모양의 시트를 띄워 닫을 수 있게 한다 */
function CategoryDeleteBottomSheetLoading() {
  const sheet = useSheetRoute('/settings/category-settings');
  const [isDelayElapsed, setIsDelayElapsed] = useState(false);

  useEffect(() => {
    const delayTimer = setTimeout(() => setIsDelayElapsed(true), LOADING_SHEET_DELAY_MS);

    return () => clearTimeout(delayTimer);
  }, []);

  if (!isDelayElapsed) {
    return null;
  }

  return (
    <BottomSheet isOpen={sheet.isOpen} onOpenChange={sheet.onOpenChange}>
      <VStack gap={20} accessibilityState={{ busy: true }}>
        <VStack gap={6}>
          <TextSkeleton size="t3" className="w-3/4" />
          <TextSkeleton size="b3" className="w-1/2" />
        </VStack>
        <VStack gap={12}>
          <Skeleton className="h-32 rounded-3xl" />
          <Skeleton className="h-24 rounded-3xl" />
        </VStack>
      </VStack>
    </BottomSheet>
  );
}
CategoryDeleteBottomSheet.Loading = CategoryDeleteBottomSheetLoading;

function CategoryDeleteBottomSheetError({ reset }: QueryErrorFallbackProps) {
  const sheet = useSheetRoute('/settings/category-settings');

  return (
    <BottomSheet isOpen={sheet.isOpen} onOpenChange={sheet.onOpenChange}>
      <QueryErrorFallback
        placement="inline"
        reset={reset}
        onInquiry={(href) => sheet.close({ type: 'dismiss-to', href })}
      />
    </BottomSheet>
  );
}
CategoryDeleteBottomSheet.Error = CategoryDeleteBottomSheetError;

interface CategoryDeleteConfirmBottomSheetProps extends Pick<
  ComponentProps<typeof ConfirmBottomSheet>,
  'isOpen' | 'onOpenChange' | 'onFinish'
> {
  category: TodoCategoryWithCount;
  preview: TodoCategoryDeletionPreview;
}

/** 옮길 것이 없어 확인만 받는다. 지우는 동안 시트를 남기고, 실패하면 mutation이 토스트로 한 번 알린 뒤 다시 누를 수 있다 */
function CategoryDeleteConfirmBottomSheet({
  category,
  preview,
  ...sheetProps
}: CategoryDeleteConfirmBottomSheetProps) {
  const { t } = useTranslation(['todo', 'common']);
  const deleteCategory = useMutation(useDeleteTodoCategoryMutationOptions());
  const deletionPlan = TodoCategoryDeletionPolicy.findDeletionPlan(preview, null);

  return (
    <ConfirmBottomSheet
      {...sheetProps}
      title={t('categoryDelete.title', { name: category.name })}
      description={
        TodoCategoryDeletionPolicy.canDelete(preview)
          ? t('categoryDelete.description')
          : t('categoryDelete.lastCategory')
      }
      cancelLabel={t('common:actions.cancel')}
      confirmLabel={t('common:actions.delete')}
      confirmVariant="danger"
      confirmTestID="category-delete-confirm"
      isConfirmDisabled={deletionPlan == null}
      onConfirm={
        deletionPlan == null
          ? undefined
          : () => deleteCategory.mutateAsync({ id: category.id, deletion: deletionPlan })
      }
    />
  );
}

interface TodoHandlingBottomSheetProps extends Pick<
  ComponentProps<typeof BottomSheet>,
  'isOpen' | 'onOpenChange'
> {
  category: TodoCategoryWithCount;
  preview: TodoCategoryDeletionPreview;
  onClose: () => void;
}

/** 지우는 동안에도 끌어내리거나 뒤로 가면 닫힌다. 요청은 이어지고 결과는 mutation이 토스트로 알린다 */
function TodoHandlingBottomSheet({
  category,
  preview,
  isOpen,
  onOpenChange,
  onClose,
}: TodoHandlingBottomSheetProps) {
  const { t } = useTranslation(['todo', 'common']);
  const { trackEvent } = useTrack();
  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const deleteCategory = useMutation(useDeleteTodoCategoryMutationOptions());
  const isDeletePending = deleteCategory.isPending;
  const [todoHandling, setTodoHandling] = useState<CategoryTodoHandling>('move');
  const [pickedMoveTargetCategoryId, setPickedMoveTargetCategoryId] = useState<number | null>(null);
  const moveTarget = TodoCategoryPolicy.findMoveTarget(
    category,
    categoriesResult.categories,
    pickedMoveTargetCategoryId,
  );
  const deletionPlan = TodoCategoryDeletionPolicy.findDeletionPlan(preview, {
    todoHandling,
    moveToCategoryId: moveTarget?.id ?? null,
  });
  const isDeletingTodos = todoHandling === 'delete';
  const todoCountBucket = toTodoCountBucket(preview.todoCount);
  const hasSeries = preview.activeSeriesCount > 0;

  useTrackView('category_delete_sheet_viewed', {
    key: String(category.id),
    params: { todo_count_bucket: todoCountBucket, has_series: hasSeries },
  });

  // 닫힘 애니메이션이 끝난 뒤에 온다. 지우는 중이거나 지운 뒤 닫힌 것은 취소가 아니다
  const handleOpenChange = (nextIsOpen: boolean) => {
    if (!nextIsOpen && !isDeletePending && !deleteCategory.isSuccess) {
      trackEvent('category_delete_cancelled', { todo_count_bucket: todoCountBucket });
    }
    onOpenChange?.(nextIsOpen);
  };

  const handleTodoHandlingChange = (value: string) => {
    const nextTodoHandling = CATEGORY_TODO_HANDLINGS.find((handling) => handling === value);
    if (nextTodoHandling != null) {
      setTodoHandling(nextTodoHandling);
    }
  };

  const handleDelete = () => {
    if (deletionPlan == null || isDeletePending) {
      return;
    }
    deleteCategory.mutate({ id: category.id, deletion: deletionPlan }, { onSuccess: onClose });
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={handleOpenChange}
      footer={
        <ButtonGroup
          secondary={
            <Button variant="tertiary" isDisabled={isDeletePending} onPress={onClose}>
              {t('common:actions.cancel')}
            </Button>
          }
          primary={
            <Button
              testID="category-delete-submit"
              variant={isDeletingTodos ? 'danger' : 'primary'}
              isDisabled={deletionPlan == null}
              isLoading={isDeletePending}
              onPress={handleDelete}
            >
              {isDeletingTodos
                ? t('categoryDelete.deleteAll.submit')
                : t('categoryDelete.move.submit')}
            </Button>
          }
        />
      }
    >
      <VStack gap={20} testID="category-delete-sheet">
        <VStack gap={6}>
          <H4>{t('categoryDelete.title', { name: category.name })}</H4>
          <DeletionSummaryText
            todoCount={preview.todoCount}
            completedTodoCount={preview.completedTodoCount}
            activeSeriesCount={preview.activeSeriesCount}
          />
        </VStack>

        <RadioGroup
          value={todoHandling}
          onValueChange={handleTodoHandlingChange}
          isDisabled={isDeletePending}
          className="gap-3"
        >
          <ChoiceOption
            testID="category-delete-handling-move"
            value="move"
            title={t('categoryDelete.move.title')}
            description={t('categoryDelete.move.description')}
          >
            {moveTarget != null && (
              <MoveTargetRow
                deletingCategory={category}
                moveTargetCategoryId={moveTarget.id}
                onMoveTargetChange={setPickedMoveTargetCategoryId}
                isDisabled={isDeletePending}
              />
            )}
          </ChoiceOption>

          <ChoiceOption
            testID="category-delete-handling-delete"
            tone="danger"
            value="delete"
            title={t('categoryDelete.deleteAll.title')}
            description={
              TodoCategoryDeletionPolicy.hasCompletionHistory(preview)
                ? t('categoryDelete.deleteAll.descriptionWithHistory')
                : t('categoryDelete.deleteAll.description')
            }
          />
        </RadioGroup>
      </VStack>
    </BottomSheet>
  );
}

type DeletionSummaryTextProps = Pick<
  TodoCategoryDeletionPreview,
  'todoCount' | 'completedTodoCount' | 'activeSeriesCount'
>;

/** 0인 개수는 문장에서 뺀다 */
function DeletionSummaryText({
  todoCount,
  completedTodoCount,
  activeSeriesCount,
}: DeletionSummaryTextProps) {
  const { t } = useTranslation('todo');
  const todos =
    completedTodoCount > 0
      ? t('categoryDelete.part.todoWithCompleted', {
          count: todoCount,
          completedCount: completedTodoCount,
        })
      : t('categoryDelete.part.todo', { count: todoCount });
  const series = t('categoryDelete.part.series', { count: activeSeriesCount });
  const summary = match({ hasTodos: todoCount > 0, hasSeries: activeSeriesCount > 0 })
    .with({ hasTodos: true, hasSeries: true }, () =>
      t('categoryDelete.summary.two', { first: todos, second: series }),
    )
    .with({ hasTodos: true, hasSeries: false }, () =>
      t('categoryDelete.summary.one', { items: todos }),
    )
    .with({ hasTodos: false }, () => t('categoryDelete.summary.one', { items: series }))
    .exhaustive();

  return (
    <Text size="b3" color="muted">
      {summary}
    </Text>
  );
}

interface MoveTargetRowProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'onPress'
> {
  deletingCategory: TodoCategory;
  moveTargetCategoryId: number;
  onMoveTargetChange: (categoryId: number) => void;
}

/** 할 일 작성기의 카테고리 고르기처럼 시트 위 시트에서 바꾼다 */
function MoveTargetRow({
  deletingCategory,
  moveTargetCategoryId,
  onMoveTargetChange,
  className,
  ...props
}: MoveTargetRowProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const openSheet = useOpenSheet();
  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const moveTarget = TodoCategoryPolicy.findCategory(
    categoriesResult.categories,
    moveTargetCategoryId,
  );

  if (moveTarget == null) {
    return null;
  }

  const openMoveTargetPicker = async () => {
    const categoryId = await openSheet<number>((close) => (
      <QueryErrorBoundary fallback={CategoryPicker.Error}>
        <Suspense fallback={<CategoryPicker.Loading />}>
          <MoveTargetPicker
            value={moveTargetCategoryId}
            onChange={close}
            deletingCategory={deletingCategory}
          />
        </Suspense>
      </QueryErrorBoundary>
    ));
    if (categoryId != null) {
      onMoveTargetChange(categoryId);
    }
  };

  return (
    <PressableFeedback
      testID="category-delete-move-target"
      accessibilityRole="button"
      accessibilityLabel={t('categoryDelete.move.target', { name: moveTarget.name })}
      className={cn('rounded-field', className)}
      onPress={openMoveTargetPicker}
      {...props}
    >
      <PressableFeedback.Highlight className="rounded-field" />
      <ListRow
        left={
          <CategoryIcon icon={getCategoryIcon(moveTarget)} color={moveTarget.color} size="sm" />
        }
        contents={
          <Text size="b3" numberOfLines={1}>
            {moveTarget.name}
          </Text>
        }
        right={
          <ArrowRightIcon
            width={fontScaledSize(16)}
            height={fontScaledSize(16)}
            colorClassName="text-muted"
          />
        }
        horizontalPadding="medium"
        className="rounded-field bg-overlay"
      />
    </PressableFeedback>
  );
}

interface MoveTargetPickerProps extends Omit<ComponentProps<typeof CategoryPicker>, 'filters'> {
  deletingCategory: TodoCategory;
}

/** 누르면 바로 정해진다. 시트가 내려가는 동안 누른 줄에 체크가 옮겨 가 보인다 */
function MoveTargetPicker({ deletingCategory, value, onChange }: MoveTargetPickerProps) {
  const [selected, setSelected] = useState(value);

  return (
    <CategoryPicker
      value={selected}
      onChange={(categoryId) => {
        setSelected(categoryId);
        onChange(categoryId);
      }}
      filters={(candidate) => TodoCategoryPolicy.isMoveTarget(candidate, deletingCategory)}
    />
  );
}
