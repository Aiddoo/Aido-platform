import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { ANIMATION } from '@src/shared/constants/animation';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Box,
  HStack,
  InlineAlert,
  QueryErrorBoundary,
  SettingsListGroup,
  ShapesIcon,
  Spacing,
  Text,
  VStack,
  TextSkeleton,
  WordWrapText,
} from '@src/shared/ui';
import { compact, take, keyBy, range } from 'es-toolkit';
import { Surface, PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';
import { Suspense, useState, Fragment } from 'react';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { match } from 'ts-pattern';

import {
  type TodoImportCollection,
  TodoImportCollectionPolicy,
} from '../domains/todo-import-collection.model';
import {
  type TodoImportCategoryMode,
  type TodoImportPlan,
  TodoImportPlanPolicy,
} from '../domains/todo-import-plan.model';
import type { TodoImportTarget } from '../domains/todo-import-target.model';
import { TodoImportTargetPolicy } from '../domains/todo-import-target.model';
import { useFormatImportTargetName } from '../hooks/use-format-import-target-name';
import { useFormatPlacementStatus } from '../hooks/use-format-placement-status';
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
import { ImportDestinationInput } from './import-destination-input';

const CATEGORY_MODE_ENTERING = FadeIn.duration(ANIMATION.durationMs.slow).reduceMotion(
  ReduceMotion.System,
);
const DOWN_ARROW_SIZE_PT = 20;

interface TodoImportCategoriesStepProps {
  plan: TodoImportPlan;
  /** 서버가 넣을 곳을 받지 않은 캘린더의 사유. 키는 캘린더 키다 */
  errorMessages: Readonly<Record<string, string>>;
  onCategoryModeChange: (categoryMode: TodoImportCategoryMode) => void;
  onSingleTargetChange: (target: TodoImportTarget) => void;
  onCollectionTargetChange: (collectionKey: string, target: TodoImportTarget) => void;
}

/** 고른 캘린더를 한 곳에, 또는 캘린더마다 다른 곳에 넣는다 */
export function TodoImportCategoriesStep({
  plan,
  errorMessages,
  onCategoryModeChange,
  onSingleTargetChange,
  onCollectionTargetChange,
}: TodoImportCategoriesStepProps) {
  const { t } = useTranslation('todoImport');
  const fontScaledSize = useFontScaledSize();
  const downArrowSize = fontScaledSize(DOWN_ARROW_SIZE_PT);

  // 처음 그릴 때(앞 단계에서 돌아올 때 포함)는 그대로 두고, 넣는 방법을 바꿀 때만 스며들듯 바뀐다
  const [isModeSwitched, setIsModeSwitched] = useState(false);
  const modeEntering = isModeSwitched ? CATEGORY_MODE_ENTERING : undefined;

  const [firstErrorMessage = null] = Object.values(errorMessages);

  return (
    <>
      {firstErrorMessage != null && (
        <>
          <InlineAlert status="danger" title={t('categories.rejected.summary')} />
          <Spacing size={12} />
        </>
      )}

      {match(TodoImportPlanPolicy.getCategoryMode(plan))
        .with('single', () => (
          <Animated.View key="single" entering={modeEntering}>
            <Surface className="px-0 py-2">
              <TodoImportCategoriesStep.SourceSummary
                collections={plan.collections}
                className="px-4 pt-2"
              />
              <Box
                className="rotate-90 self-center"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <ArrowRightIcon
                  width={downArrowSize}
                  height={downArrowSize}
                  colorClassName="text-accent-soft-foreground"
                />
              </Box>
              <QueryErrorBoundary fallback={ImportDestinationInput.Error}>
                <Suspense fallback={<ImportDestinationInput.Loading />}>
                  {/* 처음 한 번 넣을 곳을 짚는다. 누름은 아래 줄로 넘겨 첫 탭이 안내만 닫지 않는다 */}
                  <CoachmarkPopover
                    kind="todo-import-destination"
                    description={t('categories.coachmark')}
                    Icon={ShapesIcon}
                    placement="bottom"
                    align="center"
                    avoidCollisions
                    isPassThrough
                  >
                    <ImportDestinationInput
                      collections={plan.collections}
                      value={plan.singleTarget}
                      errorMessage={firstErrorMessage}
                      onChange={onSingleTargetChange}
                    />
                  </CoachmarkPopover>
                </Suspense>
              </QueryErrorBoundary>
            </Surface>
          </Animated.View>
        ))
        .with('separate', () => (
          <Animated.View key="separate" entering={modeEntering}>
            <QueryErrorBoundary fallback={CategoryMappingList.Error}>
              <Suspense
                fallback={<CategoryMappingList.Loading rowCount={plan.collections.length} />}
              >
                <CategoryMappingList
                  value={plan}
                  errorMessages={errorMessages}
                  onItemChange={onCollectionTargetChange}
                />
              </Suspense>
            </QueryErrorBoundary>
          </Animated.View>
        ))
        .exhaustive()}

      {TodoImportPlanPolicy.canSplit(plan) && (
        <>
          <Spacing size={12} />
          <SettingsListGroup>
            <SettingsListGroup.Toggle
              label={t('categories.separate')}
              isSelected={plan.categoryMode === 'separate'}
              onSelectedChange={(isSelected) => {
                setIsModeSwitched(true);
                onCategoryModeChange(isSelected ? 'separate' : 'single');
              }}
            />
          </SettingsListGroup>
        </>
      )}
    </>
  );
}

interface TodoImportCategoriesStepSourceSummaryProps extends Pick<
  ComponentProps<typeof VStack>,
  'className'
> {
  collections: readonly TodoImportCollection[];
}

/** 이름을 다 적는 캘린더 수. 넘으면 나머지는 수로 줄여 20개를 골라도 넣을 곳이 화면 밖으로 밀리지 않는다 */
const NAMED_CALENDAR_COUNT = 3;

function TodoImportCategoriesStepSourceSummary({
  collections,
  className,
}: TodoImportCategoriesStepSourceSummaryProps) {
  const { t } = useTranslation('todoImport');

  const namedCollections = take(collections, NAMED_CALENDAR_COUNT);
  const restCount = collections.length - namedCollections.length;
  const events = t('categories.eventCount', {
    count: TodoImportCollectionPolicy.calculateItemCount(collections),
  });
  const rest = restCount === 0 ? null : t('categories.moreCalendars', { count: restCount });

  return (
    <VStack
      gap={4}
      accessible
      accessibilityLabel={compact([
        events,
        ...namedCollections.map(({ title }) => title),
        rest,
      ]).join(', ')}
      className={className}
    >
      <Text size="b1" weight="bold" className="tabular-nums">
        {events}
      </Text>
      <HStack className="flex-wrap gap-x-3 gap-y-0.5">
        {namedCollections.map(({ collectionKey, color, title }) => (
          <HStack key={collectionKey} align="center" gap={6} className="max-w-full">
            <CalendarColorDot color={color} />
            <Text size="b4" color="muted" numberOfLines={1} className="shrink">
              {title}
            </Text>
          </HStack>
        ))}
        {rest != null && (
          <Text size="b4" color="muted">
            {rest}
          </Text>
        )}
      </HStack>
    </VStack>
  );
}
TodoImportCategoriesStep.SourceSummary = TodoImportCategoriesStepSourceSummary;

interface CategoryMappingListProps {
  value: TodoImportPlan;
  // 서버가 넣을 곳을 받지 않은 캘린더의 사유. 키는 캘린더 키다
  errorMessages: Readonly<Record<string, string>>;
  // 시트를 연 동안 계획이 바뀌어도 덮지 않게 바뀐 줄만 알리고, 부르는 쪽이 그때의 계획에 넣는다
  onItemChange: (collectionKey: string, target: TodoImportTarget) => void;
}

// 캘린더가 이보다 많으면 출처 계정마다 나눠 묶는다
const GROUP_THRESHOLD_COUNT = 8;
const MAPPING_ARROW_SIZE = 16;

// 캘린더마다 넣을 곳. 캘린더가 많으면 출처 계정마다 묶어 줄마다 적던 계정을 묶음 이름으로 알린다
function CategoryMappingList({ value, errorMessages, onItemChange }: CategoryMappingListProps) {
  const { t } = useTranslation('todoImport');
  const { placements, categoriesById, defaultTarget } = useSuspenseTodoImportPlacements({
    plan: value,
  });
  const formatTargetName = useFormatImportTargetName();
  const formatPlacementStatus = useFormatPlacementStatus();
  const openTargetSheet = useOpenCategoryTargetSheet();
  const groups = groupCollectionsBySource(value.collections);
  const targetsByCollection = TodoImportPlanPolicy.getTargetsByCollection(value, defaultTarget);
  const placementsByTarget = keyBy(placements, ({ target }) =>
    TodoImportTargetPolicy.getIdentity(target),
  );

  const formatSource = ({ provider, accountLabel }: TodoImportSourceGroup) =>
    compact([t(getCalendarSourceLabelKey(provider)), accountLabel]).join(' · ');

  const renderItem = (
    collection: TodoImportCollection,
    sourceLabel: string | null,
    showSeparator: boolean,
  ) => {
    const { collectionKey } = collection;
    const target = targetsByCollection.get(collectionKey);
    const appearance = target == null ? null : findTargetAppearance(target, categoriesById);
    const placement =
      target == null ? null : placementsByTarget[TodoImportTargetPolicy.getIdentity(target)];
    const status =
      appearance == null || placement == null
        ? null
        : formatPlacementStatus(placement, appearance.name);

    const handlePress = () => {
      if (target == null) {
        return;
      }
      openTargetSheet({
        subject: { kind: 'calendar', collection },
        value: target,
        otherTargets: TodoImportPlanPolicy.getOtherTargets(value, { defaultTarget, collectionKey }),
        onChange: (nextTarget) => onItemChange(collectionKey, nextTarget),
      });
    };

    return (
      <Fragment key={collectionKey}>
        {showSeparator && <SettingsListGroup.Separator />}
        <CategoryMappingList.Item
          collection={collection}
          sourceLabel={sourceLabel}
          appearance={appearance}
          targetName={formatTargetName(appearance)}
          warningMessage={status?.isWarning === true ? status.message : null}
          errorMessage={errorMessages[collectionKey] ?? null}
          onPress={handlePress}
        />
      </Fragment>
    );
  };

  if (value.collections.length <= GROUP_THRESHOLD_COUNT) {
    return (
      <SettingsListGroup>
        {groups.map((group, groupIndex) => {
          const sourceLabel = formatSource(group);
          return group.collections.map((collection, index) =>
            renderItem(collection, sourceLabel, groupIndex > 0 || index > 0),
          );
        })}
      </SettingsListGroup>
    );
  }

  return (
    <VStack gap={12}>
      {groups.map((group) => (
        <SettingsListGroup key={group.sourceKey} label={formatSource(group)}>
          {group.collections.map((collection, index) => renderItem(collection, null, index > 0))}
        </SettingsListGroup>
      ))}
    </VStack>
  );
}

interface CategoryMappingItemProps {
  collection: TodoImportCollection;
  sourceLabel: string | null;
  appearance: TodoImportTargetAppearance | null;
  targetName: string;
  warningMessage: string | null;
  errorMessage: string | null;
  onPress: () => void;
}

function CategoryMappingListItem({
  collection,
  sourceLabel,
  appearance,
  targetName,
  warningMessage,
  errorMessage,
  onPress,
}: CategoryMappingItemProps) {
  const { t } = useTranslation('todoImport');
  const fontScaledSize = useFontScaledSize();
  const arrowSize = fontScaledSize(MAPPING_ARROW_SIZE);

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
      className="min-h-16 justify-center gap-1 px-4 py-2"
      onPress={onPress}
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

interface CategoryMappingLoadingProps {
  rowCount: number;
}

/** 고른 캘린더 수만큼 받은 뒤와 같은 높이의 줄을 그린다 */
function CategoryMappingListLoading({ rowCount }: CategoryMappingLoadingProps) {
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
