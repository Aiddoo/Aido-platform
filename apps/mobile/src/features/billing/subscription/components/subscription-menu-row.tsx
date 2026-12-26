import { MyPageMenuRow } from '@src/features/identity/user/components/my-page-menu-row';
import { PremiumAccessPolicy } from '@src/features/identity/user/domains/premium-access.model';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useTranslation } from '@src/shared/i18n';
import { CrownDuoIcon, SettingsListGroup } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';

import { SUBSCRIPTION_PATHNAME } from '../constants/subscription.constants';
import { PlanTypeValue } from './plan-type-value';

/** 마이 탭의 구독 줄. 결제일과 보상은 구독 화면이 말하고 여기서는 손볼 일이 있을 때만 한 줄을 붙인다 */
export function SubscriptionMenuRow() {
  const { t } = useTranslation(['user', 'subscription']);
  const { data: user } = useQuery({ ...useGetMeQueryOptions(), throwOnError: false });
  const isPaymentUnconfirmed =
    user != null && PremiumAccessPolicy.isInBillingGrace(user.premiumAccess);

  return (
    <MyPageMenuRow
      icon={<SettingsListGroup.Icon Icon={CrownDuoIcon} />}
      label={t('user:mypage.items.subscription')}
      description={isPaymentUnconfirmed ? t('subscription:menu.paymentUnconfirmed') : undefined}
      pathname={SUBSCRIPTION_PATHNAME}
      value={<PlanTypeValue />}
    />
  );
}
