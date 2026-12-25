import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  HStack,
  SettingsListGroup,
  Text,
  TextSkeleton,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { compact, range } from 'es-toolkit';
import { PressableFeedback, Skeleton } from 'heroui-native';
import { type ComponentProps, Fragment } from 'react';

import type { TodoImportCollection } from '../domains/todo-import-collection.model';
import { TodoImportPlacementPolicy } from '../domains/todo-import-placement.model';
import { type TodoImportPlan, TodoImportPlanPolicy } from '../domains/todo-import-plan.model';
import { createDefaultTarget, type TodoImportTarget } from '../domains/todo-import-target.model';
import { useFormatImportTargetName } from '../hooks/use-format-import-target-name';
import { useFormatPlacementStatus } from '../hooks/use-format-placement-status';
import { useNewCategoryDefaults } from '../hooks/use-new-category-defaults';
import { useOpenCategoryTargetSheet } from '../hooks/use-open-category-target-sheet';
import { useSuspenseTodoImportPlacements } from '../hooks/use-suspense-todo-import-placements';
import {
  findTargetAppearance,
  getCalendarSourceLabelKey,
  groupCollectionsBySource,
  type TodoImportSourceGroup,
  type TodoImportTargetAppearance,
} from '../utils/todo-import.view-model';
import { CalendarColorDot } from './calendar-color-dot';

interface CategoryMappingListProps {
  value: TodoImportPlan;
  // 서버가 넣을 곳을 받지 않은 캘린더의 사유. 키는 캘린더 키다
  errorMessages: Readonly<Record<string, string>>;
  // 시트를 연 동안 계획이 바뀌어도 덮지 않게 바뀐 줄만 알리고, 부르는 쪽이 그때의 계획에 넣는다
  onItemChange: (collectionKey: string, target: TodoImportTarget) => void;
}

// 캘린더가 이보다 많으면 출처 계정마다 나눠 묶는다
const GROUP_THRESHOLD_COUNT = 8;
const ARROW_SIZE = 16;

// 캘린더마다 넣을 곳. 줄마다 "캘린더 → 아이두 카테고리"로 읽히고, 누르면 그 줄의 넣을 곳을 고르게 한다.
// 고른 카테고리의 서버 한도만 읽어, 자리가 모자라 일정을 건너뛰는 줄에 경고를 단다.
// 캘린더가 많으면 출처 계정마다 묶어 줄마다 적던 계정을 묶음 이름으로 알린다
export function CategoryMappingList({
  value: plan,
  errorMessages,
  onItemChange,
}: CategoryMappingListProps) {
  const { t } = useTranslation('todoImport');
  const newCategoryDefaults = useNewCategoryDefaults();
  const formatPlacementStatus = useFormatPlacementStatus();
  const openTargetSheet = useOpenCategoryTargetSheet();

  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const placements = useSuspenseTodoImportPlacements({ plan });

  const { categories } = categoriesResult;
  const defaultTarget = createDefaultTarget(categories, newCategoryDefaults);
  const groups = groupCollectionsBySource(plan.collections);

  const formatSource = ({ provider, accountLabel }: TodoImportSourceGroup) =>
    compact([t(getCalendarSourceLabelKey(provider)), accountLabel]).join(' · ');

  const handleItemPress = (collection: TodoImportCollection) => {
    const { collectionKey } = collection;
    const value = TodoImportPlanPolicy.findTarget(plan, { defaultTarget, collectionKey });
    if (value == null) {
      return;
    }
    openTargetSheet({
      subject: { kind: 'calendar', collection },
      value,
      otherTargets: TodoImportPlanPolicy.getOtherTargets(plan, { defaultTarget, collectionKey }),
      onChange: (target) => onItemChange(collectionKey, target),
    });
  };

  const getItemProps = (collection: TodoImportCollection) => {
    const { collectionKey } = collection;
    const target = TodoImportPlanPolicy.findTarget(plan, { defaultTarget, collectionKey });
    const appearance = target == null ? null : findTargetAppearance(target, categories);
    const placement =
      target == null ? null : TodoImportPlacementPolicy.findByTarget(placements, target);
    const status =
      appearance == null || placement == null
        ? null
        : formatPlacementStatus(placement, appearance.name);

    return {
      collection,
      appearance,
      warningMessage: status?.isWarning === true ? status.message : null,
      errorMessage: errorMessages[collectionKey] ?? null,
      onPress: () => handleItemPress(collection),
    };
  };

  if (plan.collections.length <= GROUP_THRESHOLD_COUNT) {
    return (
      <SettingsListGroup>
        {groups.map((group, groupIndex) =>
          group.collections.map((collection, index) => (
            <Fragment key={collection.collectionKey}>
              {(groupIndex > 0 || index > 0) && <SettingsListGroup.Separator />}
              <CategoryMappingList.Item
                {...getItemProps(collection)}
                sourceLabel={formatSource(group)}
              />
            </Fragment>
          )),
        )}
      </SettingsListGroup>
    );
  }

  return (
    <VStack gap={12}>
      {groups.map((group) => (
        <SettingsListGroup key={group.sourceKey} label={formatSource(group)}>
          {group.collections.map((collection, index) => (
            <Fragment key={collection.collectionKey}>
              {index > 0 && <SettingsListGroup.Separator />}
              <CategoryMappingList.Item {...getItemProps(collection)} sourceLabel={null} />
            </Fragment>
          ))}
        </SettingsListGroup>
      ))}
    </VStack>
  );
}

interface ItemProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'accessibilityLabel' | 'accessibilityRole'
> {
  collection: TodoImportCollection;
  // 이름과 색이 같은 캘린더를 가리는 서비스·계정. 묶음 이름이 이미 알리면 null이다
  sourceLabel: string | null;
  // 넣을 아이두 카테고리. 고른 카테고리가 삭제됐으면 null이다
  appearance: TodoImportTargetAppearance | null;
  // 자리가 모자라 이 줄의 일정 일부를 건너뛸 때의 안내
  warningMessage: string | null;
  errorMessage: string | null;
}

/** 왼쪽은 기기의 캘린더, 오른쪽은 넣을 아이두 카테고리다. 이름이 길면 두 줄까지 보이고 끝을 줄인다 */
function CategoryMappingListItem({
  collection,
  sourceLabel,
  appearance,
  warningMessage,
  errorMessage,
  className,
  ...props
}: ItemProps) {
  const { t } = useTranslation('todoImport');
  const fontScaledSize = useFontScaledSize();
  const formatTargetName = useFormatImportTargetName();
  const arrowSize = fontScaledSize(ARROW_SIZE);
  const targetName = formatTargetName(appearance);

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={compact([
        t('categories.rowLabel', {
          source: t(getCalendarSourceLabelKey(collection.accountProvider)),
          calendar: collection.title,
          target: appearance?.name ?? targetName,
        }),
        warningMessage,
        errorMessage,
      ]).join(', ')}
      accessibilityHint={t('categories.rowHint')}
      className={cn('min-h-16 justify-center gap-1 px-4 py-2', className)}
      {...props}
    >
      <PressableFeedback.Highlight />
      <HStack align="center" gap={10}>
        <CalendarColorDot color={collection.color} />
        <VStack flex={1}>
          <Text size="b2" weight="semibold" numberOfLines={2}>
            {collection.title}
          </Text>
          <Text size="b4" color="muted" numberOfLines={1} className="tabular-nums">
            {compact([sourceLabel, t('calendars.itemCount', { count: collection.itemCount })]).join(
              ' · ',
            )}
          </Text>
        </VStack>
        <ArrowRightIcon width={arrowSize} height={arrowSize} colorClassName="text-muted" />
        <HStack flex={1} align="center" gap={8}>
          {appearance != null && (
            <CategoryIcon icon={appearance.icon} color={appearance.color} size="sm" />
          )}
          <Text size="b2" weight="semibold" numberOfLines={2} className="shrink">
            {targetName}
          </Text>
        </HStack>
      </HStack>
      {warningMessage != null && (
        <WordWrapText size="b4" color="danger" className="tabular-nums">
          {warningMessage}
        </WordWrapText>
      )}
      {errorMessage != null && (
        <WordWrapText size="b4" color="danger">
          {errorMessage}
        </WordWrapText>
      )}
    </PressableFeedback>
  );
}

function CategoryMappingListItemLoading() {
  return (
    <HStack align="center" gap={10} className="min-h-16 px-4 py-2">
      <Skeleton className="size-3 rounded-full" />
      <VStack flex={1}>
        <TextSkeleton size="b2" className="w-20" />
        <TextSkeleton size="b4" className="w-12" />
      </VStack>
      <HStack flex={1} align="center" gap={8}>
        <Skeleton className="size-6 rounded-full" />
        <TextSkeleton size="b2" className="w-16" />
      </HStack>
    </HStack>
  );
}
CategoryMappingListItem.Loading = CategoryMappingListItemLoading;

CategoryMappingList.Item = CategoryMappingListItem;

interface LoadingProps {
  rowCount: number;
}

/** 고른 캘린더 수만큼 받은 뒤와 같은 높이의 줄을 그린다 */
function CategoryMappingListLoading({ rowCount }: LoadingProps) {
  return (
    <SettingsListGroup>
      {range(Math.min(rowCount, GROUP_THRESHOLD_COUNT)).map((index) => (
        <Fragment key={index}>
          {index > 0 && <SettingsListGroup.Separator />}
          <CategoryMappingList.Item.Loading />
        </Fragment>
      ))}
    </SettingsListGroup>
  );
}
CategoryMappingList.Loading = CategoryMappingListLoading;

CategoryMappingList.Error = SettingsListGroup.Error;
