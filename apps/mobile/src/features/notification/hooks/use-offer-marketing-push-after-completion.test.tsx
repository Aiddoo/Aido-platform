import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import { emitTodoCompletionChanged } from '@src/core/events/todo-completion-changed';
import { createSessionEpoch } from '@src/core/session/session-epoch';
import { createConsent } from '@src/features/identity/consent/__tests__/consent.fixtures';
import { CONSENT_QUERY_KEYS } from '@src/features/identity/consent/queries/consent-query-keys';
import { createPreferenceDto } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { getNowInstant } from '@src/shared/date/clock';
import { readStoredValue } from '@src/shared/storage/define-stored-value';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createPendingResponse,
  createTestQueryClient,
  setupFakeTimersPerTest,
  createTestDi,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { PUSH_PERMISSION_QUERY_KEYS } from '../queries/push-permission-query-keys';
import { marketingPushPromptStoredValue } from '../schemas/marketing-push-prompt-storage.schema';
import { useOfferMarketingPushAfterCompletion } from './use-offer-marketing-push-after-completion';

const OFFER_DELAY_MS = 700;

function OfferProbe() {
  useOfferMarketingPushAfterCompletion();
  return null;
}

async function renderOffer({ user = createUser() } = {}) {
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me(), user);
  queryClient.setQueryData(
    CONSENT_QUERY_KEYS.detail(),
    createConsent({ marketingPushAgreedAt: null }),
  );
  queryClient.setQueryData(PUSH_PERMISSION_QUERY_KEYS.current(), {
    status: 'GRANTED',
    canAskAgain: false,
  });
  const httpClient = createHttpClientStub();
  httpClient.get.mockResolvedValue(ok(createPreferenceDto({ pushEnabled: true })));
  const analytics = createAnalyticsStub();
  const sessionEpoch = createSessionEpoch();
  // 앱처럼 Overlay 호스트를 LocalDateProvider 안에 둔다(제안 시트가 날짜 형식을 쓴다)
  const { di } = await renderScreen(<OfferProbe />, {
    di: createTestDi({ ports: { httpClient, analytics, sessionEpoch, queryClient } }),
    withLocalDate: true,
    withOverlay: true,
  });
  return { analytics, httpClient, sessionEpoch, syncStorage: di.syncStorage };
}

describe('useOfferMarketingPushAfterCompletion', () => {
  setupFakeTimersPerTest();

  it('설정 화면을 열지 않아 알림 설정이 캐시에 없어도 받아 와서 제안한다', async () => {
    // Given
    const { analytics, httpClient } = await renderOffer();

    // When
    await act(async () => {
      emitTodoCompletionChanged({ isCompleted: true });
      await jest.advanceTimersByTimeAsync(OFFER_DELAY_MS);
    });

    // Then
    expect(httpClient.get).toHaveBeenCalledWith('v1/auth/preference', expect.anything());
    expect(analytics.trackEvent).toHaveBeenCalledWith('marketing_push_prompt_shown', {
      source: 'completion_sheet',
    });
  });

  it('가입한 날에는 할 일을 끝내도 제안하지 않는다', async () => {
    // Given
    const { analytics } = await renderOffer({ user: createUser({ createdAt: getNowInstant() }) });

    // When
    await act(async () => {
      emitTodoCompletionChanged({ isCompleted: true });
      await jest.advanceTimersByTimeAsync(OFFER_DELAY_MS);
    });

    // Then
    expect(analytics.trackEvent).not.toHaveBeenCalledWith(
      'marketing_push_prompt_shown',
      expect.anything(),
    );
  });

  it('완료를 취소한 변경에는 제안하지 않는다', async () => {
    // Given
    const { analytics } = await renderOffer();

    // When
    await act(async () => {
      emitTodoCompletionChanged({ isCompleted: false });
      await jest.advanceTimersByTimeAsync(OFFER_DELAY_MS);
    });

    // Then
    expect(analytics.trackEvent).not.toHaveBeenCalledWith(
      'marketing_push_prompt_shown',
      expect.anything(),
    );
  });

  it('출시된 앱이 남긴 닫은 시각이 있으면 다시 제안하지 않는다', async () => {
    // Given
    const { analytics, syncStorage } = await renderOffer();
    syncStorage.set(
      `aido_notification_marketing_push_prompt_v1:${createUser().id}`,
      JSON.stringify({ dismissedAt: getNowInstant() }),
    );

    // When
    await act(async () => {
      emitTodoCompletionChanged({ isCompleted: true });
      await jest.advanceTimersByTimeAsync(OFFER_DELAY_MS);
    });

    // Then
    expect(analytics.trackEvent).not.toHaveBeenCalledWith(
      'marketing_push_prompt_shown',
      expect.anything(),
    );
  });

  it('알림 설정을 읽는 사이 로그아웃하면 시트를 띄우지 않는다', async () => {
    // Given
    const { analytics, httpClient, sessionEpoch } = await renderOffer();
    const preference = createPendingResponse(ok(createPreferenceDto({ pushEnabled: true })));
    httpClient.get.mockReturnValueOnce(preference.response);
    await act(async () => {
      emitTodoCompletionChanged({ isCompleted: true });
      await jest.advanceTimersByTimeAsync(OFFER_DELAY_MS);
    });

    // When
    sessionEpoch.advance();
    await act(async () => {
      preference.settle();
      await jest.runOnlyPendingTimersAsync();
    });

    // Then
    expect(analytics.trackEvent).not.toHaveBeenCalledWith(
      'marketing_push_prompt_shown',
      expect.anything(),
    );
    expect(screen.queryByText('받을게요')).toBeNull();
  });

  it('동의하면 시트가 닫히는 순간에도 거절로 남기지 않는다', async () => {
    // Given
    const { analytics, httpClient, syncStorage } = await renderOffer();
    httpClient.patch.mockResolvedValue(
      ok({ marketingPushAgreedAt: '2026-03-01T12:00:00.000Z', marketingPushWithdrawnAt: null }),
    );
    await act(async () => {
      emitTodoCompletionChanged({ isCompleted: true });
      await jest.advanceTimersByTimeAsync(OFFER_DELAY_MS);
    });

    // When
    await act(async () => {
      await fireEvent.press(await screen.findByText('받을게요'));
      await jest.runOnlyPendingTimersAsync();
    });

    // Then
    expect(analytics.trackEvent).toHaveBeenCalledWith('marketing_push_opted_in', {
      source: 'completion_sheet',
    });
    expect(analytics.trackEvent).not.toHaveBeenCalledWith(
      'marketing_push_prompt_dismissed',
      expect.anything(),
    );
    expect(
      readStoredValue(syncStorage, marketingPushPromptStoredValue, createUser().id).dismissedAt,
    ).toBeNull();
  });
});
