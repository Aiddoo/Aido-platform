import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { useTranslation } from '@src/shared/i18n';
import {
  HStack,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { compact } from 'es-toolkit';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';

import type { TodoImportCollection } from '../domains/todo-import-collection.model';
import { TodoImportPlacementPolicy } from '../domains/todo-import-placement.model';
import { type TodoImportPlan, TodoImportPlanPolicy } from '../domains/todo-import-plan.model';
import { createDefaultTarget, type TodoImportTarget } from '../domains/todo-import-target.model';
import { useFormatImportTargetName } from '../hooks/use-format-import-target-name';
import { useFormatPlacementStatus } from '../hooks/use-format-placement-status';
import { useNewCategoryDefaults } from '../hooks/use-new-category-defaults';
import { useOpenCategoryTargetSheet } from '../hooks/use-open-category-target-sheet';
import { useSuspenseTodoImportPlacements } from '../hooks/use-suspense-todo-import-placements';
import { findTargetAppearance } from '../utils/todo-import.view-model';

interface ImportDestinationInputProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'accessibilityLabel' | 'accessibilityRole'
> {
  collections: readonly TodoImportCollection[];
  // null은 아직 고르지 않아 기본 넣을 곳이다
  value: TodoImportTarget | null;
  // 서버가 이곳을 받지 않은 이유
  errorMessage: string | null;
  onChange: (target: TodoImportTarget) => void;
}

// 가져온 일정을 모두 넣을 아이두 카테고리. 누르면 넣을 곳을 고르게 하고, 이 카테고리의 서버 한도만 읽어 몇 개가 들어가는지 센다.
// 넘쳐도 막지 않고 몇 개를 건너뛰는지 경고로 알린다(서버가 가까운 날짜부터 넣는다)
export function ImportDestinationInput({
  collections,
  value,
  errorMessage,
  onChange,
  onPress,
  className,
  ...props
}: ImportDestinationInputProps) {
  const { t } = useTranslation('todoImport');
  const newCategoryDefaults = useNewCategoryDefaults();
  const formatTargetName = useFormatImportTargetName();
  const formatPlacementStatus = useFormatPlacementStatus();
  const openTargetSheet = useOpenCategoryTargetSheet();

  const plan: TodoImportPlan = {
    collections: [...collections],
    categoryMode: 'single',
    singleTarget: value,
    targets: {},
  };

  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const placements = useSuspenseTodoImportPlacements({ plan });

  const destination = TodoImportPlanPolicy.getDestination(
    plan,
    createDefaultTarget(categoriesResult.categories, newCategoryDefaults),
  );
  // 고른 카테고리가 삭제됐으면 null이다
  const appearance = findTargetAppearance(destination, categoriesResult.categories);
  const name = formatTargetName(appearance);
  const placement = TodoImportPlacementPolicy.findByTarget(placements, destination);
  const status =
    appearance == null || placement == null
      ? null
      : formatPlacementStatus(placement, appearance.name);
  const [firstCollection] = collections;

  const openDestinationSheet = () => {
    if (firstCollection == null) {
      return;
    }
    openTargetSheet({
      subject: TodoImportPlanPolicy.canSplit(plan)
        ? { kind: 'allCalendars', collections }
        : { kind: 'calendar', collection: firstCollection },
      value: destination,
      otherTargets: [],
      onChange,
    });
  };

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={compact([
        t('categories.destinationLabel'),
        name,
        status?.message,
        errorMessage,
        t('categories.change'),
      ]).join(', ')}
      className={cn('min-h-16 justify-center px-4 py-3', className)}
      {...props}
      onPress={(event) => {
        openDestinationSheet();
        // 감싼 코치마크(Popover.Trigger asChild)가 넣은 onPress를 시트 열기 뒤에 이어 불러, 같은 탭이 안내도 닫는다
        if (typeof onPress === 'function') {
          onPress(event);
        }
      }}
    >
      <PressableFeedback.Highlight />
      <HStack align="center" gap={12}>
        {appearance != null && <CategoryIcon icon={appearance.icon} color={appearance.color} />}
        <VStack flex={1}>
          <Text size="b2" weight="semibold" numberOfLines={2}>
            {name}
          </Text>
          {status != null && (
            <Text size="b4" color={status.isWarning ? 'danger' : 'muted'} className="tabular-nums">
              {status.message}
            </Text>
          )}
          {errorMessage != null && (
            <Text size="b4" color="danger">
              {errorMessage}
            </Text>
          )}
        </VStack>
        <Text size="b3" weight="semibold" color="accent">
          {t('categories.change')}
        </Text>
      </HStack>
    </PressableFeedback>
  );
}

/** 받은 뒤와 같은 그림 크기와 두 줄 높이 */
function ImportDestinationInputLoading() {
  return (
    <HStack align="center" gap={12} className="min-h-16 px-4 py-3">
      <Skeleton className="size-7 rounded-full" />
      <VStack flex={1}>
        <TextSkeleton size="b2" className="w-24" />
        <TextSkeleton size="b4" className="w-40" />
      </VStack>
      <TextSkeleton size="b3" className="w-10" />
    </HStack>
  );
}
ImportDestinationInput.Loading = ImportDestinationInputLoading;

/** 줄 자리에서 다시 시도한다 */
function ImportDestinationInputError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('todoImport');

  return (
    <QueryErrorFallback.Inline
      message={t('categories.loadFailed')}
      reset={reset}
      className="px-4 py-3"
    />
  );
}
ImportDestinationInput.Error = ImportDestinationInputError;
