import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTranslation } from '@src/shared/i18n';
import { HStack, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { formatCount, formatPercent } from '@src/shared/utils/number-format';
import { Chip } from 'heroui-native';
import type { ReactNode } from 'react';
import { match } from 'ts-pattern';

import { type AiReport, ReportPolicy } from '../domains/report.model';

interface CompletionRateHeadlineProps {
  report: AiReport;
}

export function CompletionRateHeadline({ report }: CompletionRateHeadlineProps) {
  const { t } = useTranslation('ai');
  const { locale } = useDateFormatContext();

  return (
    <VStack gap={2}>
      <Text size="b4" color="muted">
        {t('report.card.completionRate')}
      </Text>
      {match(ReportPolicy.getCompletionTrend(report))
        .with({ kind: 'noActivity' }, () => (
          <Text size="b2" weight="semibold" color="muted">
            {t('report.headline.noActivity')}
          </Text>
        ))
        .with({ kind: 'firstReport' }, ({ completionRate }) => (
          <RateRow rate={formatPercent(completionRate, locale)} />
        ))
        .with({ kind: 'improved' }, ({ completionRate, changePoints }) => (
          <RateRow
            rate={formatPercent(completionRate, locale)}
            changeChip={
              <Chip size="sm" variant="soft" color="success" pointerEvents="none">
                <Chip.Label>
                  {t('report.headline.improved', { points: formatCount(changePoints, locale) })}
                </Chip.Label>
              </Chip>
            }
          />
        ))
        .with({ kind: 'declined' }, ({ completionRate, changePoints }) => (
          <RateRow
            rate={formatPercent(completionRate, locale)}
            changeChip={
              <Chip size="sm" variant="soft" color="default" pointerEvents="none">
                <Chip.Label>
                  {t('report.headline.declined', { points: formatCount(changePoints, locale) })}
                </Chip.Label>
              </Chip>
            }
          />
        ))
        .with({ kind: 'unchanged' }, ({ completionRate }) => (
          <RateRow
            rate={formatPercent(completionRate, locale)}
            changeChip={
              <Chip size="sm" variant="soft" color="default" pointerEvents="none">
                <Chip.Label>{t('report.headline.unchanged')}</Chip.Label>
              </Chip>
            }
          />
        ))
        .exhaustive()}
    </VStack>
  );
}

function CompletionRateHeadlineLoading() {
  return (
    <VStack gap={2}>
      <TextSkeleton size="b4" className="w-12" />
      <TextSkeleton size="h1" className="w-28" />
    </VStack>
  );
}
CompletionRateHeadline.Loading = CompletionRateHeadlineLoading;

function RateRow({ rate, changeChip }: { rate: string; changeChip?: ReactNode }) {
  return (
    <HStack align="center" gap={8}>
      <Text size="h1" weight="bold" className="tabular-nums">
        {rate}
      </Text>
      {changeChip}
    </HStack>
  );
}
