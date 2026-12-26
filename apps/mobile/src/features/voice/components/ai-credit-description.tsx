import { useIsConfirmingPremium } from '@src/features/billing/subscription/hooks/use-is-confirming-premium';
import { useQuotaStatus } from '@src/features/billing/subscription/hooks/use-quota-status';
import { useLocaleContext } from '@src/shared/hooks/use-locale-context';
import { useTranslation } from '@src/shared/i18n';
import { BottomSheet } from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { match } from 'ts-pattern';

/** 나누면 AI를 한 번 쓴다는 것과 남은 횟수. 숫자는 서버 값이고 모르면 적지 않는다 */
export function AiCreditDescription() {
  const { t } = useTranslation('voice');
  const { intlLocale } = useLocaleContext();
  const isConfirmingPremium = useIsConfirmingPremium();
  const { status } = useQuotaStatus('AI_PARSE');

  return (
    <BottomSheet.Description>
      {match({ isConfirmingPremium, status })
        .with({ isConfirmingPremium: true }, () => t('credit.confirming'))
        .with({ status: { type: 'remaining' } }, ({ status: { count } }) =>
          t('credit.useWithRemaining', { amount: formatCount(count, intlLocale) }),
        )
        .otherwise(() => t('credit.use'))}
    </BottomSheet.Description>
  );
}
