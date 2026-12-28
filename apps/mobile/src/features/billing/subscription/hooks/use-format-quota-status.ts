import { useLocaleContext } from '@src/shared/hooks/use-locale-context';
import { useTranslation } from '@src/shared/i18n';
import { formatCount } from '@src/shared/utils/number-format';
import { match } from 'ts-pattern';

import type { QuotaStatus } from '../domains/feature-quota.model';

export function useFormatQuotaStatus() {
  const { t } = useTranslation('subscription');
  const { intlLocale } = useLocaleContext();

  return (status: QuotaStatus) =>
    match(status)
      .with({ type: 'untracked' }, () => null)
      .with({ type: 'remaining' }, ({ count }) =>
        t('quota.remaining', { amount: formatCount(count, intlLocale) }),
      )
      .with({ type: 'used-up', period: 'month' }, () => t('quota.usedUpMonth'))
      .with({ type: 'used-up', period: 'day' }, () => t('quota.usedUpDay'))
      .exhaustive();
}
