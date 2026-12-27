import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { DatePickerCalendar } from '@src/features/planning/todo/components/date-picker-calendar';
import { PickerTitleBar } from '@src/features/planning/todo/components/picker-title-bar';
import type { DateKey } from '@src/shared/date/date-key';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { SettingsListGroup, SheetHeaderLayout, useOpenSheet, VStack } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

import {
  findLastAllowedDate,
  type TodoImportRange,
  TodoImportRangePolicy,
} from '../domains/todo-import-range.model';
import { ImportFreePlanNotice } from './import-free-plan-notice';

interface ImportRangeInputProps extends ComponentProps<typeof SettingsListGroup> {
  value: TodoImportRange;
  onChange: (range: TodoImportRange) => void;
}

// 가져올 기간의 첫날과 끝 날. 기간을 함께 바꾸는 빠른 선택은 children으로 같은 카드 위쪽에 둔다. 누르면 날짜 시트를 열고, 요금제 기간(서버 CALENDAR_IMPORT 한도)을 넘는 날은 시트가 막는다
export function ImportRangeInput({ value, onChange, children, ...props }: ImportRangeInputProps) {
  const { t } = useTranslation('todoImport');
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const openSheet = useOpenSheet();

  // 요금제를 아직 모르면 막지 않는다. 서버가 시작할 때 기간을 다시 확인한다
  const { data: snapshot } = useQuery(useGetEntitlementsQueryOptions());

  const lastAllowedDate = findLastAllowedDate(
    todayKey,
    snapshot == null ? null : EntitlementPolicy.findLimit(snapshot, 'CALENDAR_IMPORT'),
  );
  const startLabel = formatYearAwareDateKeyLabel(value.startDate, todayKey, dateFormatContext);
  const endLabel = formatYearAwareDateKeyLabel(value.endDate, todayKey, dateFormatContext);

  const handleStartPress = async () => {
    const startDate = await openSheet<DateKey>(
      (close) => (
        <ImportDateBottomSheet
          title={t('range.start')}
          value={value.startDate}
          onChange={close}
          onCancel={() => close()}
          minimum={todayKey}
          maximum={lastAllowedDate}
        />
      ),
      { hasFixedHeader: true },
    );
    if (startDate != null) {
      onChange(TodoImportRangePolicy.withStartDate(value, startDate));
    }
  };

  const handleEndPress = async () => {
    const endDate = await openSheet<DateKey>(
      (close) => (
        <ImportDateBottomSheet
          title={t('range.end')}
          value={value.endDate}
          onChange={close}
          onCancel={() => close()}
          minimum={value.startDate}
          maximum={lastAllowedDate}
        />
      ),
      { hasFixedHeader: true },
    );
    if (endDate != null) {
      onChange(TodoImportRangePolicy.withEndDate(value, endDate));
    }
  };

  return (
    <SettingsListGroup {...props}>
      {children}
      <SettingsListGroup.Item
        label={t('range.start')}
        value={<SettingsListGroup.Value>{startLabel}</SettingsListGroup.Value>}
        accessibilityLabel={`${t('range.start')}, ${startLabel}`}
        onPress={handleStartPress}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item
        label={t('range.end')}
        value={<SettingsListGroup.Value>{endLabel}</SettingsListGroup.Value>}
        accessibilityLabel={`${t('range.end')}, ${endLabel}`}
        onPress={handleEndPress}
      />
    </SettingsListGroup>
  );
}

interface ImportDateBottomSheetProps {
  // 첫날·끝 날 중 무엇을 고르는지
  title: string;
  value: DateKey;
  onChange: (dateKey: DateKey) => void;
  onCancel: () => void;
  minimum: DateKey;
  // null이면 막지 않는다
  maximum: DateKey | null;
}

// 날을 누르면 확인 없이 바로 고른다. 무료 플랜이면 고를 수 없는 날이 왜 막혔는지 아래에 적는다
function ImportDateBottomSheet({
  title,
  value,
  onChange,
  onCancel,
  minimum,
  maximum,
}: ImportDateBottomSheetProps) {
  return (
    <SheetHeaderLayout gap={8} header={<PickerTitleBar title={title} onCancel={onCancel} />}>
      <VStack gap={16}>
        <DatePickerCalendar value={value} onChange={onChange} minimum={minimum} maximum={maximum} />
        <ImportFreePlanNotice />
      </VStack>
    </SheetHeaderLayout>
  );
}
