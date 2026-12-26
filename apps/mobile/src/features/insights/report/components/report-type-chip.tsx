import { useTranslation } from '@src/shared/i18n';
import { Chip } from 'heroui-native';
import type { ComponentProps } from 'react';
import { match } from 'ts-pattern';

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

  return match(type)
    .with('WEEKLY', () => (
      <Chip size="sm" variant="soft" {...props}>
        <Chip.Label>{t(getReportTypeLabelKey('WEEKLY'))}</Chip.Label>
      </Chip>
    ))
    .with('MONTHLY', () => (
      <Chip size="sm" variant="soft" color="success" {...props}>
        <Chip.Label>{t(getReportTypeLabelKey('MONTHLY'))}</Chip.Label>
      </Chip>
    ))
    .exhaustive();
}
