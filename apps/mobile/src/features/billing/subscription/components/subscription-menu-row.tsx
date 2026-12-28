import { MyPageMenuRow } from '@src/features/identity/user/components/my-page-menu-row';
import { PremiumAccessPolicy } from '@src/features/identity/user/domains/premium-access.model';
import {
  selectPremiumAccess,
  useGetMeQueryOptions,
} from '@src/features/identity/user/queries/user.queries';
import { useTranslation } from '@src/shared/i18n';
import { CrownIcon, SettingsListGroup } from '@src/shared/ui';
import { useQueries } from '@tanstack/react-query';

import { SUBSCRIPTION_PATHNAME } from '../constants/subscription.constants';
import { selectAccessTier, useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';
import { getPlanTypeLabelKey } from '../utils/plan-type-label.view-model';

/** 마이 탭의 구독 줄. 결제일과 보상은 구독 화면이 말하고 여기서는 손볼 일이 있을 때만 한 줄을 붙인다 */
export function SubscriptionMenuRow() {
  const { t } = useTranslation(['user', 'subscription']);
  const [{ data: access }, { data: tier }] = useQueries({
    queries: [
      { ...useGetMeQueryOptions(), select: selectPremiumAccess, throwOnError: false },
      { ...useGetEntitlementsQueryOptions(), select: selectAccessTier, throwOnError: false },
    ],
  });
  const isPaymentUnconfirmed = access != null && PremiumAccessPolicy.isInBillingGrace(access);

  return (
    <MyPageMenuRow
      icon={<SettingsListGroup.Icon Icon={CrownIcon} />}
      label={t('user:mypage.items.subscription')}
      description={isPaymentUnconfirmed ? t('subscription:menu.paymentUnconfirmed') : undefined}
      pathname={SUBSCRIPTION_PATHNAME}
      value={
        access != null && tier != null ? (
          <SettingsListGroup.Value testID="plan-type-value">
            {t(getPlanTypeLabelKey(access, { tier }), { ns: 'subscription' })}
          </SettingsListGroup.Value>
        ) : null
      }
    />
  );
}
