import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  CalendarIcon,
  CalendarImportIcon,
  ShapesIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  SettingsListGroup,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';

import { TodoImportPlacementPolicy } from '../domains/todo-import-placement.model';
import type { TodoImportPlan } from '../domains/todo-import-plan.model';
import type { TodoImportRange } from '../domains/todo-import-range.model';
import { useFormatImportTargetName } from '../hooks/use-format-import-target-name';
import { useSuspenseTodoImportPlacements } from '../hooks/use-suspense-todo-import-placements';
import {
  findTargetAppearance,
  formatImportRange,
  formatUnbreakableLabel,
  getImportRangeLabels,
} from '../utils/todo-import.view-model';

interface ImportReviewSummaryProps extends Omit<
  ComponentProps<typeof SettingsListGroup>,
  'children' | 'label'
> {
  plan: TodoImportPlan;
  range: TodoImportRange;
  onRangePress: () => void;
  onCalendarsPress: () => void;
  onDestinationPress: () => void;
}

// 가져오기 직전에 기간·캘린더·넣을 곳을 한 줄씩 다시 보이고, 누르면 고치러 간다.
// 카테고리 단계가 받아 둔 조회를 다시 받지 않아 그 단계가 보인 수와 같다
export function ImportReviewSummary({
  plan,
  range,
  onRangePress,
  onCalendarsPress,
  onDestinationPress,
  ...props
}: ImportReviewSummaryProps) {
  const { t } = useTranslation('todoImport');
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const formatTargetName = useFormatImportTargetName();

  const { data: categoriesResult } = useSuspenseQuery({
    ...useGetTodoCategoriesQueryOptions(),
    refetchOnMount: false,
  });
  const placements = useSuspenseTodoImportPlacements({ plan, refetchOnMount: false });

  const { start, end } = getImportRangeLabels(range, todayKey, dateFormatContext);
  const summary = TodoImportPlacementPolicy.getSummary(placements);
  // 자리가 모자라면 실제로 들어가는 수를 함께 센다
  const events =
    summary.placedCount < summary.totalCount
      ? t('categories.eventCountPartial', { total: summary.totalCount, count: summary.placedCount })
      : t('categories.eventCount', { count: summary.totalCount });
  const calendars = t('options.calendars', { count: plan.collections.length, events });
  const singleTarget = TodoImportPlacementPolicy.findSingleTarget(placements);
  // 한 곳이면 이름을 부른다. 고른 카테고리가 그사이 지워져 이름을 모르면 곳 수로 센다
  const appearance =
    singleTarget == null ? null : findTargetAppearance(singleTarget, categoriesResult.categories);
  const destination =
    appearance == null
      ? t('options.destinationCount', { count: summary.destinationCount })
      : formatTargetName(appearance);

  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Item
        label={t('options.rangeLabel')}
        description={formatUnbreakableLabel(formatImportRange(range, todayKey, dateFormatContext))}
        icon={<SettingsListGroup.Icon Icon={CalendarIcon} />}
        accessibilityLabel={`${t('options.rangeLabel')}, ${
          end == null ? start : t('options.rangeSpoken', { start, end })
        }`}
        accessibilityHint={t('options.editHint')}
        onPress={onRangePress}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item
        label={t('options.calendarsLabel')}
        description={calendars}
        icon={<SettingsListGroup.Icon Icon={CalendarImportIcon} />}
        accessibilityLabel={`${t('options.calendarsLabel')}, ${calendars}`}
        accessibilityHint={t('options.editHint')}
        onPress={onCalendarsPress}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item
        label={t('categories.destinationLabel')}
        description={destination}
        icon={<SettingsListGroup.Icon Icon={ShapesIcon} />}
        accessibilityLabel={`${t('categories.destinationLabel')}, ${destination}`}
        accessibilityHint={t('options.editHint')}
        onPress={onDestinationPress}
      />
    </SettingsListGroup>
  );
}

function ImportReviewSummaryLoading() {
  const icon = <Skeleton className="size-6 rounded-full" />;

  return (
    <SettingsListGroup>
      <SettingsListGroup.Item.Loading icon={icon} descriptionLines={1} />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item.Loading icon={icon} descriptionLines={1} />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item.Loading icon={icon} descriptionLines={1} />
    </SettingsListGroup>
  );
}
ImportReviewSummary.Loading = ImportReviewSummaryLoading;

/** 카테고리 단계와 같은 조회라 같은 문구로 그 자리에서 다시 시도한다 */
function ImportReviewSummaryError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('todoImport');

  return <QueryErrorFallback.Inline message={t('categories.loadFailed')} reset={reset} />;
}
ImportReviewSummary.Error = ImportReviewSummaryError;
