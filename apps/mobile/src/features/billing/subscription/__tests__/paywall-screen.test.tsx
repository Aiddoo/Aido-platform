import { PurchasesGatewayError } from '@src/core/ports/purchases-gateway';
import { PREMIUM_ME_EXAMPLES } from '@src/features/identity/user/__tests__/premium-access.fixtures';
import { toUser } from '@src/features/identity/user/apis/user.mapper';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { getTrackedEvents } from '@src/testing/core';
import { act, fireEvent, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { router, usePathname } from 'expo-router';

import PaywallScreen from '../../../../../app/(app)/paywall';
import { ENTITLEMENT_QUERY_KEYS } from '../queries/entitlement-query-keys';
import { createEntitlementSnapshot } from './entitlement.fixtures';
import {
  FREE,
  MONTHLY_AND_ANNUAL,
  renderCheckoutScreen,
  type ScreenState,
} from './subscription.test-utils';

const PURCHASED = {
  type: 'purchased',
  status: { activeEntitlements: [], managementUrl: null },
} as const;

function renderPaywallScreen(
  routeParams: Record<string, string> = {},
  state: ScreenState | null = FREE,
) {
  jest.mocked(usePathname).mockReturnValue('/paywall');
  return renderCheckoutScreen(
    <PaywallScreen />,
    state,
    () => Promise.resolve(MONTHLY_AND_ANNUAL),
    routeParams,
  );
}

describe('PaywallScreen', () => {
  it('결제하는 동안 다시 눌러도 결제는 하나만 하고, 끝나면 산 요금제로 넘어간다', async () => {
    // Given
    const { purchases, analytics } = await renderPaywallScreen();
    const purchase = Promise.withResolvers<typeof PURCHASED>();
    purchases.purchase.mockReturnValue(purchase.promise);
    const button = await screen.findByRole('button', { name: '연간으로 시작하기' });

    // When
    await act(async () => fireEvent.press(button));
    await waitFor(() =>
      expect(
        screen.getByTestId('subscription-purchase').props.accessibilityState.disabled,
      ).toBeTruthy(),
    );
    await act(async () => fireEvent.press(screen.getByTestId('subscription-purchase')));
    await act(async () => purchase.resolve(PURCHASED));

    // Then
    expect(await screen.findByTestId('subscription-welcome')).toBeTruthy();
    expect(purchases.purchase).toHaveBeenCalledTimes(1);
    expect(getTrackedEvents(analytics, 'subscription_started')).toHaveLength(1);
  });

  it('결제 창에서 취소하면 아무 안내 없이 고른 요금제 그대로 다시 살 수 있다', async () => {
    // Given
    const user = userEvent.setup();
    const { purchases, analytics } = await renderPaywallScreen({ plan: 'monthly' });
    purchases.purchase.mockRejectedValue(new PurchasesGatewayError('cancelled', null, 'cancelled'));

    // When
    await user.press(await screen.findByRole('button', { name: '월간으로 시작하기' }));
    await waitFor(() => expect(getTrackedEvents(analytics, 'purchase_cancelled')).toHaveLength(1));

    // Then
    expect(screen.queryByText('결제를 마치지 못했어요')).toBeNull();
    expect(screen.queryByTestId('subscription-welcome')).toBeNull();
    const button = await screen.findByRole('button', { name: '월간으로 시작하기' });
    expect(button.props.accessibilityState.disabled).toBeFalsy();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('돌아갈 화면이 없으면 시작 화면을 닫은 뒤 산 구독이 이용 중으로 보인다', async () => {
    // Given
    const user = userEvent.setup();
    jest.mocked(router.canGoBack).mockReturnValue(false);
    const { purchases, queryClient } = await renderPaywallScreen();
    purchases.purchase.mockResolvedValue(PURCHASED);
    await user.press(await screen.findByRole('button', { name: '연간으로 시작하기' }));
    const done = await screen.findByTestId('subscription-welcome-done');
    // 서버가 스토어 결제를 반영했다
    await act(async () => {
      queryClient.setQueryData(
        USER_QUERY_KEYS.me(),
        toUser(PREMIUM_ME_EXAMPLES.cancelledWithBanked),
      );
      queryClient.setQueryData(
        ENTITLEMENT_QUERY_KEYS.snapshot(),
        createEntitlementSnapshot({ tier: 'PREMIUM' }),
      );
    });

    // When
    await user.press(done);

    // Then
    expect(await screen.findByTestId('subscription-receipt-paid')).toBeTruthy();
    expect(screen.queryByTestId('subscription-paywall')).toBeNull();
    expect(router.back).not.toHaveBeenCalled();
  });

  it.each([
    ['녹음', { feature: 'VOICE_NOTE' }, '녹음 정리하러 가기'],
    ['AI 할 일', { feature: 'AI_PARSE' }, '할 일 이어서 만들기'],
    ['리포트', { feature: 'AI_REPORT' }, 'AI 리포트 보러 가기'],
    ['친구 추가', { feature: 'FRIEND' }, '친구 추가하러 가기'],
    ['막힌 일 없이', {}, '확인'],
  ])(
    '%s에서 왔으면 산 뒤 하던 화면으로 한 번 돌아간다',
    async (_case, routeParams, resumeLabel) => {
      // Given
      const user = userEvent.setup();
      const { purchases } = await renderPaywallScreen(routeParams);
      purchases.purchase.mockResolvedValue(PURCHASED);
      await user.press(await screen.findByRole('button', { name: '연간으로 시작하기' }));
      const welcome = await screen.findByTestId('subscription-welcome');

      // When
      await user.press(screen.getByRole('button', { name: resumeLabel }));

      // Then
      expect(within(welcome).getByText('연 ₩29,900')).toBeTruthy();
      expect(router.back).toHaveBeenCalledTimes(1);
      expect(router.push).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(router.replace).not.toHaveBeenCalled();
    },
  );

  it('사지 않고 닫으면 하던 화면으로 돌아가고 결제 창을 열지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { purchases } = await renderPaywallScreen({ feature: 'VOICE_NOTE' });
    await screen.findByRole('button', { name: '연간으로 시작하기' });

    // When
    await user.press(screen.getByRole('button', { name: '닫기' }));

    // Then
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(purchases.purchase).not.toHaveBeenCalled();
  });
});
