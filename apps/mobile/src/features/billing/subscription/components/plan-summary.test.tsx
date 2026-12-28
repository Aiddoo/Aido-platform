import '@src/shared/i18n/init';
import { PLAN_CATALOG } from '@aido/api/vocabulary';
import { MyPageMenuNavigationProvider } from '@src/features/identity/user/hooks/use-my-page-menu-navigation';
import { createTestDi, deliverQueryNotifications, setupFakeTimersPerTest } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { act, screen } from '@testing-library/react-native';

import { createEntitlementSnapshot, ENTITLEMENT_NOW } from '../__tests__/entitlement.fixtures';
import { ENTITLEMENT_QUERY_KEYS } from '../queries/entitlement-query-keys';
import { PlanSummary } from './plan-summary';

describe('PlanSummary', () => {
  setupFakeTimersPerTest({ now: ENTITLEMENT_NOW, advanceTimers: true });

  it('무료 한도를 소진한 사용자가 구독하면 이전 잔여 횟수와 가입 버튼이 함께 사라진다', async () => {
    // Given
    const di = createTestDi();
    const queryKey = ENTITLEMENT_QUERY_KEYS.snapshot();
    di.queryClient.setQueryData(
      queryKey,
      createEntitlementSnapshot({ used: { AI_PARSE: PLAN_CATALOG.AI_PARSE.free } }),
    );
    await renderScreen(
      <MyPageMenuNavigationProvider>
        <PlanSummary />
      </MyPageMenuNavigationProvider>,
      { di, withLocalDate: true },
    );
    expect(screen.getByText('이번 달 다 썼어요')).toBeOnTheScreen();
    expect(screen.getByTestId('plan-summary-see-premium')).toBeOnTheScreen();

    // When
    await act(async () => {
      di.queryClient.setQueryData(queryKey, createEntitlementSnapshot({ tier: 'PREMIUM' }));
      await deliverQueryNotifications();
    });

    // Then
    expect(screen.queryByTestId('quota-summary')).toBeNull();
    expect(screen.queryByTestId('plan-summary-see-premium')).toBeNull();
  });
});
