import { useQuotaStatus } from '@src/features/billing/subscription/hooks/use-quota-status';
import { useLocaleContext } from '@src/shared/hooks/use-locale-context';
import { useTranslation } from '@src/shared/i18n';
import { Text } from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';

/** 말하면 AI를 한 번 쓴다는 것과 남은 횟수. 무제한이거나 다 썼거나 모르면 적지 않는다 */
export function AiCreditLine() {
  const { t } = useTranslation('voice');
  const { intlLocale } = useLocaleContext();
  const { status } = useQuotaStatus('AI_PARSE');

  if (status.type !== 'remaining') {
    return null;
  }
  return (
    <Text size="b4" color="muted">
      {t('credit.use', { amount: formatCount(status.count, intlLocale) })}
    </Text>
  );
}
