import { ReorderCoachmark } from '@src/features/device/coachmark/components/reorder-coachmark';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMoveItemActions } from '@src/shared/hooks/use-move-item-actions';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import {
  type MovedPosition,
  type MoveOffset,
  useReorderableList,
} from '@src/shared/hooks/use-reorderable-list';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  ListRow,
  MenuIcon,
  QueryErrorFallback,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { getAccessibilityActionProps } from '@src/shared/utils/accessibility-actions';
import { cn } from '@src/shared/utils/cn';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { PressableFeedback, Skeleton } from 'heroui-native';
import ReorderableList, { useIsActive, useReorderableDrag } from 'react-native-reorderable-list';

import type { TodoCategoryWithCount } from '../domains/todo-categories.model';
import { TodoCategoryPolicy } from '../domains/todo-category.model';
import { useReorderTodoCategoryMutationOptions } from '../queries/todo-category.mutations';
import { useGetTodoCategoriesQueryOptions } from '../queries/todo-category.queries';
import { CategoryIcon } from './category-icon';

const HANDLE_ICON_SIZE = 18;
/** 집은 줄이 옅어지지 않게 한다. 렌더마다 새로 만들면 모든 줄이 다시 그려진다 */
const LIFTED_ROW_ANIMATIONS = { opacity: 1 } as const;

/** 누르면 고치고 길게 누르면 옮긴다. 카드와 제목은 화면이 감싼다 */
export function CategoryList() {
  const { data: categoriesResult, dataUpdatedAt } = useSuspenseQuery(
    useGetTodoCategoriesQueryOptions(),
  );
  // `useMutation`이 주는 객체는 렌더마다 새것이라 통째로 쓰면 옮기는 함수를 받는 모든 줄이 다시 그려진다
  const {
    mutate: reorderCategory,
    isPending: isReordering,
    error: reorderError,
  } = useMutation(useReorderTodoCategoryMutationOptions());
  const { moveItem, ...reorderableList } = useReorderableList({
    items: categoriesResult.categories,
    updatedAt: dataUpdatedAt,
    isPending: isReordering,
    error: reorderError,
    getItemId: (category) => category.id,
    isOptimistic: (category) => TodoCategoryPolicy.isOptimisticCategory(category),
    onReorder: ({ instruction: { movedId, targetId, position } }) => {
      reorderCategory({
        id: movedId,
        input: { targetCategoryId: targetId, position },
      });
    },
  });
  const categoryCount = reorderableList.data.length;

  return (
    <ReorderableList
      {...reorderableList}
      // 켜지 않으면 React Native가 렌더마다 행 함수를 새로 만들어 모든 행이 다시 그려진다
      strictMode
      shouldUpdateActiveItem
      cellAnimations={LIFTED_ROW_ANIMATIONS}
      // 목록 위에 나타나면 행이 통째로 밀려 누르려던 곳이 움직인다. 나타나고 닫혀도 행은 그 자리다
      ListFooterComponent={
        TodoCategoryPolicy.canReorder(reorderableList.data) ? (
          <Box className="px-2 pt-2">
            <ReorderCoachmark kind="category" />
          </Box>
        ) : undefined
      }
      keyExtractor={(category) => String(category.id)}
      renderItem={({ item, index }) => (
        <CategoryList.Item
          category={item}
          isFirst={index === 0}
          isLast={index === categoryCount - 1}
          onMove={moveItem}
        />
      )}
    />
  );
}

interface CategoryListItemProps {
  category: TodoCategoryWithCount;
  isFirst: boolean;
  isLast: boolean;
  onMove: (categoryId: number, offset: MoveOffset) => MovedPosition | null;
}

function CategoryListItem({ category, isFirst, isLast, onMove }: CategoryListItemProps) {
  const { t } = useTranslation('settings');
  const fontScaledSize = useFontScaledSize();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const drag = useReorderableDrag();
  const isHeld = useIsActive();
  const moveActions = useMoveItemActions({ id: category.id, isFirst, isLast, onMove });
  const isOptimistic = TodoCategoryPolicy.isOptimisticCategory(category);
  const todoCount = t('categorySettings.todoCount', { count: category.todoCount });

  return (
    <PressableFeedback
      testID={`category-row-${category.id}`}
      accessibilityRole="button"
      accessibilityLabel={category.name}
      accessibilityValue={{ text: todoCount }}
      {...getAccessibilityActionProps(isOptimistic ? [] : moveActions)}
      isDisabled={isOptimistic}
      onPress={() =>
        push({
          pathname: '/todo-categories/[categoryId]/edit',
          params: { categoryId: category.id },
        })
      }
      onLongPress={drag}
      className={cn('rounded-field', isHeld && 'bg-surface shadow-md shadow-black/10')}
    >
      <PressableFeedback.Highlight className="rounded-field" />
      <ListRow
        left={<CategoryIcon icon={TodoCategoryPolicy.getIcon(category)} color={category.color} />}
        contents={
          <VStack gap={2}>
            <Text size="b2" weight="semibold" numberOfLines={1}>
              {category.name}
            </Text>
            <Text size="b4" color="muted" className="tabular-nums">
              {todoCount}
            </Text>
          </VStack>
        }
        right={
          <MenuIcon
            width={fontScaledSize(HANDLE_ICON_SIZE)}
            height={fontScaledSize(HANDLE_ICON_SIZE)}
            colorClassName="text-muted"
          />
        }
        horizontalPadding="medium"
      />
    </PressableFeedback>
  );
}
CategoryList.Item = CategoryListItem;

// 목록 카드 안에서 기본 오류 안내를 그대로 그린다. SettingsListGroup.Error는 카드를 한 번 더 감싼다
CategoryList.Error = QueryErrorFallback;

const LOADING_ROW_COUNT = 2;

function CategoryListLoading() {
  return range(LOADING_ROW_COUNT).map((index) => (
    <ListRow
      key={index}
      left={<Skeleton className="size-9 rounded-full" />}
      contents={
        <VStack gap={2}>
          <TextSkeleton size="b2" className="w-20" />
          <TextSkeleton size="b4" className="w-12" />
        </VStack>
      }
      horizontalPadding="medium"
    />
  ));
}
CategoryList.Loading = CategoryListLoading;
