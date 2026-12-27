import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { ANIMATION } from '@src/shared/constants/animation';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Box,
  CategoryDuoIcon,
  InlineAlert,
  QueryErrorBoundary,
  SettingsListGroup,
  Spacing,
} from '@src/shared/ui';
import { Surface } from 'heroui-native';
import { Suspense, useState } from 'react';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { match } from 'ts-pattern';

import {
  type TodoImportCategoryMode,
  type TodoImportPlan,
  TodoImportPlanPolicy,
} from '../domains/todo-import-plan.model';
import type { TodoImportTarget } from '../domains/todo-import-target.model';
import { CategoryMappingList } from './category-mapping-list';
import { ImportDestinationInput } from './import-destination-input';
import { ImportSourceSummary } from './import-source-summary';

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
              <ImportSourceSummary collections={plan.collections} className="px-4 pt-2" />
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
                    Icon={CategoryDuoIcon}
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
