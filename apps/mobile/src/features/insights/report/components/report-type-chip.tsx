import { useTranslation } from '@src/shared/i18n';
import { Chip } from 'heroui-native';
import type { ComponentProps } from 'react';

import type { ReportType } from '../domains/report.model';
import { getReportTypeLabelKey } from '../utils/report-label.view-model';

interface ReportTypeChipProps extends Omit<
  ComponentProps<typeof Chip>,
  'children' | 'color' | 'variant'
> {
  type: ReportType;
}

export function ReportTypeChip({ type, ...props }: ReportTypeChipProps) {
  const { t } = useTranslation('ai');

  return (
    <Chip
      size="sm"
      variant="soft"
      color={type === 'WEEKLY' ? 'accent' : 'default'}
      pointerEvents="none"
      {...props}
    >
      <Chip.Label>{t(getReportTypeLabelKey(type))}</Chip.Label>
    </Chip>
  );
}
