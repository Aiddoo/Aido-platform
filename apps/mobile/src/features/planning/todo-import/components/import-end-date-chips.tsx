import { useHaptics } from '@src/bootstrap/providers/di-context';
import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { PICKER_CHIP_HIT_SLOP } from '@src/features/planning/todo/components/picker-chips';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { HStack, LockIcon, VStack } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Skeleton, TagGroup } from 'heroui-native';
import type { ComponentProps } from 'react';

import {
  type TodoImportRange,
  TodoImportRangePolicy,
  type TodoImportRangePreset,
  todoImportRangePresetSchema,
} from '../domains/todo-import-range.model';
import { getRangePresetLabelKey } from '../utils/todo-import.view-model';
import { ImportFreePlanNotice } from './import-free-plan-notice';

const LOCK_ICON_SIZE = 14;

interface ImportEndDateChipsProps {
  // 칩은 첫날부터 센 기간의 끝 날을 고른다
  value: TodoImportRange;
  onChange: (range: TodoImportRange) => void;
}

// 요금제 기간(서버 CALENDAR_IMPORT 한도)을 넘는 칩은 잠그고 누르면 프리미엄 안내를 연다
export function ImportEndDateChips({ value, onChange }: ImportEndDateChipsProps) {
  const { t } = useTranslation('todoImport');
  const todayKey = useTodayKey();
  const gate = useEntitlementGate('CALENDAR_IMPORT', { surface: 'todo_import' });

  const { data: snapshot } = useSuspenseQuery(useGetEntitlementsQueryOptions());

  const horizonDays = EntitlementPolicy.findLimit(snapshot, 'CALENDAR_IMPORT');
  const selectedPreset = TodoImportRangePolicy.findPreset(value);

  const isLocked = (preset: TodoImportRangePreset) =>
    !TodoImportRangePolicy.canUsePreset(value, preset, { todayKey, horizonDays });

  const getChipProps = (preset: TodoImportRangePreset) => ({
    id: preset,
    isSelected: selectedPreset === preset,
    isLocked: isLocked(preset),
  });

  const handleSelectionChange: ComponentProps<typeof TagGroup>['onSelectionChange'] = (keys) => {
    // 고른 칩을 다시 누르면 heroui가 선택을 비운다. 기간은 늘 하나라 그대로 둔다
    const preset = todoImportRangePresetSchema.options.find((candidate) => keys.has(candidate));
    if (preset == null) {
      return;
    }
    if (isLocked(preset)) {
      gate.promptLimit();
      return;
    }
    onChange(TodoImportRangePolicy.withPreset(value, preset));
  };

  return (
    <VStack gap={8}>
      <TagGroup
        size="lg"
        selectionMode="single"
        selectedKeys={selectedPreset == null ? [] : [selectedPreset]}
        onSelectionChange={handleSelectionChange}
      >
        <TagGroup.List role="radiogroup" accessibilityLabel={t('range.title')}>
          <ImportEndDateChips.Chip {...getChipProps('week')} />
          <ImportEndDateChips.Chip {...getChipProps('month')} />
          <ImportEndDateChips.Chip {...getChipProps('quarter')} />
          <ImportEndDateChips.Chip {...getChipProps('half')} />
          <ImportEndDateChips.Chip {...getChipProps('year')} />
        </TagGroup.List>
      </TagGroup>
      {/* 누르는 영역이 줄 끝까지 늘어나지 않게 글 폭에 맞춘다 */}
      <ImportFreePlanNotice className="self-start" onPremiumPress={() => gate.promptLimit()} />
    </VStack>
  );
}

interface ChipProps {
  id: TodoImportRangePreset;
  isSelected: boolean;
  isLocked: boolean;
}

// 하나만 고르는 칩이라 목록이 아니라 라디오로 읽힌다
function ImportEndDateChipsChip({ id, isSelected, isLocked }: ChipProps) {
  const { t } = useTranslation('todoImport');
  const haptics = useHaptics();
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(LOCK_ICON_SIZE);
  const label = t(getRangePresetLabelKey(id));

  return (
    <TagGroup.Item
      id={id}
      hitSlop={PICKER_CHIP_HIT_SLOP}
      role="radio"
      accessibilityState={{ checked: isSelected }}
      accessibilityLabel={isLocked ? t('range.lockedPreset', { label }) : label}
      onPress={() => haptics.selection()}
    >
      {isLocked && (
        <LockIcon
          width={iconSize}
          height={iconSize}
          colorClassName="text-muted"
          faceColorClassName="text-accent-face-muted"
        />
      )}
      <TagGroup.ItemLabel>{label}</TagGroup.ItemLabel>
    </TagGroup.Item>
  );
}
ImportEndDateChips.Chip = ImportEndDateChipsChip;

function ImportEndDateChipsLoading() {
  return (
    <HStack gap={8} className="flex-wrap">
      <Skeleton className="h-8.25 w-14 rounded-3xl" />
      <Skeleton className="h-8.25 w-16 rounded-3xl" />
      <Skeleton className="h-8.25 w-16 rounded-3xl" />
      <Skeleton className="h-8.25 w-16 rounded-3xl" />
      <Skeleton className="h-8.25 w-14 rounded-3xl" />
    </HStack>
  );
}
ImportEndDateChips.Loading = ImportEndDateChipsLoading;
