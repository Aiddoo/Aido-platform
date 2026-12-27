import '@src/shared/i18n/init';
import { AI_DATA_SHARING_CONSENT, AI_DATA_SHARING_DECISION } from '@aido/api/vocabulary';
import { ok } from '@src/core/errors/result';
import { NetworkError } from '@src/shared/errors/infra-error';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createPendingResponse,
  createTestQueryClient,
  createTestDi,
  respondByPath,
} from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { useMutation } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react-native';

import { createConsent, createUpdateMarketingConsentDto } from '../__tests__/consent.fixtures';
import { type Consent } from '../domains/consent.model';
import { CONSENT_QUERY_KEYS } from './consent-query-keys';
import {
  useUpdateAiDataSharingConsentMutationOptions,
  useUpdateMarketingConsentMutationOptions,
  useUpdateMarketingPushConsentMutationOptions,
} from './consent.mutations';

async function renderMarketing(
  httpClient = createHttpClientStub(),
  analytics = createAnalyticsStub(),
) {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(
    CONSENT_QUERY_KEYS.detail(),
    createConsent({ marketingAgreedAt: null, marketingPushAgreedAt: null }),
  );
  const { result } = await renderScreenHook(
    () => ({
      marketing: useMutation(useUpdateMarketingConsentMutationOptions()),
      marketingPush: useMutation(useUpdateMarketingPushConsentMutationOptions()),
    }),
    { di: createTestDi({ ports: { httpClient, queryClient, analytics } }), withLocalDate: true },
  );

  return {
    cached: () => queryClient.getQueryData<Consent>(CONSENT_QUERY_KEYS.detail()),
    updateMarketing: (agreed = true) => result.current.marketing.mutateAsync({ agreed }),
    updateMarketingPush: (agreed = true) =>
      result.current.marketingPush.mutateAsync({ agreed, source: 'settings' }),
  };
}

describe('마케팅 수신 동의 토글', () => {
  it('연결이 없으면 멈추지 않고 바로 실패해 토글을 되돌리고 알린다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.patch.mockRejectedValue(new NetworkError());
    const { cached, updateMarketing } = await renderMarketing(httpClient);

    // When
    const result = updateMarketing();

    // Then
    await expect(result).rejects.toBeInstanceOf(NetworkError);
    expect(cached()?.marketingAgreedAt).toBeNull();
    expect(await screen.findAllByText(new NetworkError().message)).not.toHaveLength(0);
  });

  it('광고성 푸시 동의도 실패하면 되돌리고 알린다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.patch.mockRejectedValue(new NetworkError());
    const { cached, updateMarketingPush } = await renderMarketing(httpClient);

    // When
    const result = updateMarketingPush();

    // Then
    await expect(result).rejects.toBeInstanceOf(NetworkError);
    expect(cached()?.marketingPushAgreedAt).toBeNull();
    expect(await screen.findAllByText(new NetworkError().message)).not.toHaveLength(0);
  });
});

describe('마케팅 수신 동의 결과 알림', () => {
  it('동의하면 서버가 기록한 날짜로 전송자와 결과를 알린다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.patch.mockResolvedValue(
      ok(createUpdateMarketingConsentDto({ marketingAgreedAt: '2026-03-01T12:00:00.000Z' })),
    );
    const { updateMarketing } = await renderMarketing(httpClient);

    // When
    await act(async () => {
      await updateMarketing(true);
    });

    // Then
    expect(await screen.findAllByText('마케팅 수신에 동의했어요')).not.toHaveLength(0);
    expect(screen.getAllByText('아이두 · 2026년 3월 1일')).not.toHaveLength(0);
  });
  it('철회하면 서버가 처리한 날짜로 결과를 알린다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.patch.mockResolvedValue(
      ok(
        createUpdateMarketingConsentDto({
          marketingAgreedAt: null,
          marketingWithdrawnAt: '2026-03-02T12:00:00.000Z',
        }),
      ),
    );
    const { updateMarketing } = await renderMarketing(httpClient);

    // When
    await act(async () => {
      await updateMarketing(false);
    });

    // Then
    expect(await screen.findAllByText('마케팅 수신 동의를 철회했어요')).not.toHaveLength(0);
    expect(screen.getAllByText('아이두 · 2026년 3월 2일')).not.toHaveLength(0);
  });

  it('서버가 동의·철회 시각을 모두 싣지 않으면 결과를 알리지 않는다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.patch.mockResolvedValue(
      ok(createUpdateMarketingConsentDto({ marketingAgreedAt: null, marketingWithdrawnAt: null })),
    );
    const { updateMarketing } = await renderMarketing(httpClient);

    // When
    await act(async () => {
      await updateMarketing(false);
    });

    // Then
    expect(screen.queryByText(/마케팅 정보 수신/)).toBeNull();
  });
});

describe('마케팅 수신 동의 분석', () => {
  it.each([
    ['마케팅 정보 수신 동의', 'marketing', true, 'marketing_opted_in'],
    ['마케팅 정보 수신 철회', 'marketing', false, 'marketing_opted_out'],
    ['광고성 푸시 동의', 'marketingPush', true, 'marketing_push_opted_in'],
    ['광고성 푸시 철회', 'marketingPush', false, 'marketing_push_opted_out'],
  ] as const)(
    '설정에서 바꾼 %s를 서버가 기록하면 설정에서 바꿨다고 한 번 센다',
    async (_name, consent, agreed, eventName) => {
      // Given
      const httpClient = createHttpClientStub();
      httpClient.patch.mockImplementation(
        respondByPath({
          'v1/auth/consent/marketing': ok(createUpdateMarketingConsentDto()),
          'v1/auth/consent/marketing-push': ok({
            marketingPushAgreedAt: '2026-02-01T00:00:00.000Z',
            marketingPushWithdrawnAt: null,
          }),
        }),
      );
      const analytics = createAnalyticsStub();
      const { updateMarketing, updateMarketingPush } = await renderMarketing(httpClient, analytics);

      // When
      await act(async () => {
        await (consent === 'marketing' ? updateMarketing(agreed) : updateMarketingPush(agreed));
      });

      // Then
      expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      expect(analytics.trackEvent).toHaveBeenCalledWith(eventName, { source: 'settings' });
    },
  );
});

describe('마케팅 수신 동의를 연달아 바꿈', () => {
  it('켜기 응답이 끄기보다 먼저 와도 마지막에 고른 꺼짐을 지킨다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    const turnOn = createPendingResponse(
      ok(createUpdateMarketingConsentDto({ marketingAgreedAt: '2026-03-01T00:00:00.000Z' })),
    );
    const turnOff = createPendingResponse(
      ok(createUpdateMarketingConsentDto({ marketingAgreedAt: null })),
    );
    httpClient.patch
      .mockImplementationOnce(() => turnOn.response)
      .mockImplementationOnce(() => turnOff.response);
    const { cached, updateMarketing } = await renderMarketing(httpClient);
    const turnOnResult = updateMarketing(true);
    const turnOffResult = updateMarketing(false);
    await waitFor(() => expect(httpClient.patch).toHaveBeenCalledTimes(2));

    // When
    await act(async () => {
      turnOn.settle();
      await turnOnResult;
    });

    // Then
    expect(cached()?.marketingAgreedAt).toBeNull();
    await act(async () => {
      turnOff.settle();
      await turnOffResult;
    });
    expect(cached()?.marketingAgreedAt).toBeNull();
  });
});

describe('AI 데이터 제공 동의 저장 실패', () => {
  it('세 칸을 저장 전 값으로 되돌리고 함께 진행 중인 마케팅 토글은 지킨다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    const marketing = createPendingResponse(
      ok(createUpdateMarketingConsentDto({ marketingAgreedAt: '2026-03-01T00:00:00.000Z' })),
    );
    httpClient.patch.mockImplementation(async (path) =>
      path === 'v1/auth/consent/marketing'
        ? marketing.response
        : Promise.reject(new NetworkError()),
    );
    const queryClient = createTestQueryClient();
    const before = createConsent({
      marketingAgreedAt: null,
      aiDataSharingDecision: AI_DATA_SHARING_DECISION.UNDECIDED,
      aiDataSharingAgreedAt: null,
      aiDataSharingConsentVersion: null,
    });
    queryClient.setQueryData(CONSENT_QUERY_KEYS.detail(), before);
    const { result } = await renderScreenHook(
      () => ({
        marketing: useMutation(useUpdateMarketingConsentMutationOptions()),
        ai: useMutation(useUpdateAiDataSharingConsentMutationOptions()),
      }),
      { di: createTestDi({ ports: { httpClient, queryClient } }), withLocalDate: true },
    );
    const marketingResult = result.current.marketing.mutateAsync({ agreed: true });
    await waitFor(() =>
      expect(
        queryClient.getQueryData(CONSENT_QUERY_KEYS.detail())?.marketingAgreedAt,
      ).not.toBeNull(),
    );

    // When
    await act(async () => {
      await result.current.ai.mutateAsync({ agreed: true }).catch(() => undefined);
    });

    // Then
    const cached = queryClient.getQueryData(CONSENT_QUERY_KEYS.detail());
    expect(cached?.aiDataSharingDecision).toBe(before.aiDataSharingDecision);
    expect(cached?.aiDataSharingAgreedAt).toBe(before.aiDataSharingAgreedAt);
    expect(cached?.aiDataSharingConsentVersion).toBe(before.aiDataSharingConsentVersion);
    expect(cached?.marketingAgreedAt).not.toBeNull();
    await act(async () => {
      marketing.settle();
      await marketingResult;
    });
  });
});

describe('AI 데이터 제공 동의 저장', () => {
  it('저장하면 refreshOnAiConsentChange로 밝힌 다른 피처의 조회만 다시 받게 한다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.patch.mockResolvedValue(
      ok({
        aiDataSharingDecision: AI_DATA_SHARING_DECISION.AGREED,
        aiDataSharingAgreedAt: '2026-11-17T00:00:00.000Z',
        aiDataSharingConsentVersion: AI_DATA_SHARING_CONSENT.VERSION,
      }),
    );
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(
      CONSENT_QUERY_KEYS.detail(),
      createConsent({ aiDataSharingDecision: AI_DATA_SHARING_DECISION.UNDECIDED }),
    );
    const dependentKey = ['other-feature', 'depends-on-ai-consent'];
    const independentKey = ['other-feature', 'independent'];
    queryClient
      .getQueryCache()
      .build(queryClient, { queryKey: dependentKey, meta: { refreshOnAiConsentChange: true } });
    queryClient.getQueryCache().build(queryClient, { queryKey: independentKey });
    const { result } = await renderScreenHook(
      () => useMutation(useUpdateAiDataSharingConsentMutationOptions()),
      { di: createTestDi({ ports: { httpClient, queryClient } }), withLocalDate: true },
    );

    // When
    await act(async () => {
      await result.current.mutateAsync({ agreed: true });
    });

    // Then
    expect(queryClient.getQueryState(dependentKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(independentKey)?.isInvalidated).toBe(false);
  });
});
