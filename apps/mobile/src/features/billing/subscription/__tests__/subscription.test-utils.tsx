import '@src/shared/i18n/init';
import type { AccessTier } from '@aido/api/vocabulary';
import { ok } from '@src/core/errors/result';
import type { PurchaseOffering } from '@src/core/ports/purchases-gateway';
import { createPreferenceDto } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { toPreference } from '@src/features/identity/preference/apis/preference.mapper';
import { PREFERENCE_QUERY_KEYS } from '@src/features/identity/preference/queries/preference-query-keys';
import { PREMIUM_ME_EXAMPLES } from '@src/features/identity/user/__tests__/premium-me.fixtures';
import { createCurrentUserDto } from '@src/features/identity/user/__tests__/user.fixtures';
import { toUser } from '@src/features/identity/user/apis/user.mapper';
import { type User } from '@src/features/identity/user/domains/user.model';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { type CurrentUserResponse } from '@src/features/identity/user/schemas/user-response.schema';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createPurchasesGatewayStub,
  createRouteParamsFake,
  createTestDi,
  createTestQueryClient,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import type { ReactElement } from 'react';

import { ENTITLEMENT_QUERY_KEYS } from '../queries/entitlement-query-keys';
import { createEntitlementSnapshot, createEntitlementSnapshotDto } from './entitlement.fixtures';

type StorePackage = PurchaseOffering['packages'][number];

function createPackage(
  packageType: 'ANNUAL' | 'MONTHLY',
  price: number,
  freeTrial: StorePackage['product']['freeTrial'] = null,
): StorePackage {
  return {
    identifier: packageType.toLowerCase(),
    packageType,
    product: {
      priceString: `₩${price.toLocaleString('en-US')}`,
      price,
      currencyCode: 'KRW',
      title: packageType,
      description: null,
      freeTrial,
    },
  };
}

export const MONTHLY_AND_ANNUAL: PurchaseOffering = {
  identifier: 'default',
  packages: [createPackage('MONTHLY', 3900), createPackage('ANNUAL', 29_900)],
};

export function createAnnualTrialOffering(freeTrial: StorePackage['product']['freeTrial']) {
  return {
    identifier: 'default',
    packages: [createPackage('MONTHLY', 3900), createPackage('ANNUAL', 29_900, freeTrial)],
  } satisfies PurchaseOffering;
}

/** 연간에만 2주 무료 체험이 있고 이 사용자는 자격이 있다 */
export const ANNUAL_WITH_FREE_TRIAL = createAnnualTrialOffering({
  periodUnit: 'WEEK',
  periodNumberOfUnits: 2,
});

export interface ScreenState {
  tier: AccessTier;
  me: CurrentUserResponse;
  /** 서버 응답 대신 영속 캐시에서 복원한 내 정보 */
  restoredMe?: User;
}

export const FREE: ScreenState = {
  tier: 'FREE',
  me: createCurrentUserDto({ subscriptionStatus: 'FREE' }),
};
export const PAID: ScreenState = {
  tier: 'PREMIUM',
  me: PREMIUM_ME_EXAMPLES.rewardDuringRenewingSubscription,
};
export const REWARD: ScreenState = { tier: 'PREMIUM', me: PREMIUM_ME_EXAMPLES.newRewardAfterEnded };
export const ADMIN: ScreenState = {
  tier: 'ADMIN',
  me: createCurrentUserDto({ role: 'ADMIN', subscriptionStatus: 'FREE' }),
};

// 요금제를 받는 중에 머물러 페이월 자리(요금제 요청)만 확인하는 것이 기본이다
export async function renderCheckoutScreen(
  checkoutScreen: ReactElement,
  state: ScreenState | null,
  getOffering: () => Promise<PurchaseOffering | null> = () => new Promise(() => {}),
  routeParams: Record<string, string> = {},
) {
  createRouteParamsFake(routeParams);
  const purchases = createPurchasesGatewayStub();
  purchases.getOffering.mockImplementation(getOffering);
  const analytics = createAnalyticsStub();
  const httpClient = createHttpClientStub();
  const snapshotOptions = state == null ? {} : { tier: state.tier };
  httpClient.get.mockResolvedValue(ok(createEntitlementSnapshotDto(snapshotOptions)));
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(PREFERENCE_QUERY_KEYS.current(), toPreference(createPreferenceDto()));
  if (state != null) {
    queryClient.setQueryData(USER_QUERY_KEYS.me(), state.restoredMe ?? toUser(state.me));
    queryClient.setQueryData(
      ENTITLEMENT_QUERY_KEYS.snapshot(),
      createEntitlementSnapshot(snapshotOptions),
    );
  }
  const di = createTestDi({ ports: { httpClient, analytics, purchases, queryClient } });
  di.purchasesSession.configure();
  // 결제 Provider처럼 결제 SDK에 로그인해 둔다. 로그인 전 결제는 막힌다
  await di.purchasesSession.logIn('user-1');

  await renderScreen(checkoutScreen, { di, withLocalDate: true, withOverlay: true });

  return { purchases, analytics, queryClient };
}
