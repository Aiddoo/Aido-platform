import '@src/shared/i18n/init';
import { PLAN_CATALOG } from '@aido/api/vocabulary';
import { StaticDIProvider } from '@src/bootstrap/providers/di-context';
import { GestureHandlerProvider } from '@src/bootstrap/providers/gesture-handler-provider';
import { HeroUIProvider } from '@src/bootstrap/providers/hero-ui-provider';
import { ok } from '@src/core/errors/result';
import { createEntitlementSnapshotDto } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { FontScaleProvider } from '@src/shared/providers/font-scale-provider';
import { LocalDateProvider } from '@src/shared/providers/local-date-provider';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createAppLoggerStub,
  createTestDi,
  createTestQueryClient,
  setupViewMeasurePerTest,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { QuickVoiceQuota } from './quick-voice-quota';

let silentLogger: ReturnType<typeof createAppLoggerStub>;

beforeEach(() => {
  silentLogger = createAppLoggerStub();
});

describe('QuickVoiceQuota', () => {
  setupViewMeasurePerTest({ measure: [0, 0, 200, 20, 16, 300] });
  // 고정 초기화 시각이 지난 스냅샷은 남은 횟수를 믿지 않으므로 시계를 그 전으로 맞춘다
  setupFakeTimersPerTest({ now: new Date('2026-11-04T00:00:00.000Z'), advanceTimers: true });

  // 앱의 Provider 순서(HeroUI가 DI·Query 바깥)를 재현해야 해 renderScreen 대신 손으로 조립한다
  it('앱처럼 HeroUIProvider가 DI·Query 바깥에 있어도 ⓘ를 누르면 죽지 않고 남은 횟수를 보여 준다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.get.mockResolvedValue(ok(createEntitlementSnapshotDto()));
    await render(
      <GestureHandlerProvider>
        <FontScaleProvider>
          <HeroUIProvider
            config={{ animation: 'disable-all', devInfo: { stylingPrinciples: false } }}
          >
            <QueryClientProvider client={createTestQueryClient()}>
              <StaticDIProvider
                container={createTestDi({ ports: { httpClient, logger: silentLogger } })}
              >
                <LocalDateProvider>
                  <QuickVoiceQuota />
                </LocalDateProvider>
              </StaticDIProvider>
            </QueryClientProvider>
          </HeroUIProvider>
        </FontScaleProvider>
      </GestureHandlerProvider>,
    );

    // When
    await fireEvent.press(await screen.findByTestId('todo-ai-feature-tooltip'));

    // Then
    expect(await screen.findByText(/이번 달 \d+번 남았어요/)).toBeTruthy();
  });

  it.each(['PREMIUM', 'ADMIN'] as const)(
    '%s는 공정 사용 상한이 있어도 남은 횟수와 초기화 날을 보이지 않는다',
    async (tier) => {
      // Given
      const httpClient = createHttpClientStub();
      httpClient.get.mockResolvedValue(ok(createEntitlementSnapshotDto({ tier })));
      await renderScreen(<QuickVoiceQuota />, {
        di: createTestDi({ ports: { httpClient, logger: silentLogger } }),
        withLocalDate: true,
        withOverlay: true,
      });

      // When
      await fireEvent.press(await screen.findByTestId('todo-ai-feature-tooltip'));

      // Then
      expect(await screen.findByText('길게 말하면 AI가 할 일로 나눠요')).toBeTruthy();
      await waitFor(() => expect(httpClient.get).toHaveBeenCalled());
      expect(screen.queryByText(/번 남/)).toBeNull();
      expect(screen.queryByText(/번 생겨요/)).toBeNull();
    },
  );

  describe('이번 달 한도를 다 쓴 날', () => {
    it('이번 달 AI를 다 쓴 칩을 누르면 막힌 순간과 같은 안내를 연다', async () => {
      // Given
      const httpClient = createHttpClientStub();
      httpClient.get.mockResolvedValue(
        ok(createEntitlementSnapshotDto({ used: { AI_PARSE: PLAN_CATALOG.AI_PARSE.free } })),
      );
      const analytics = createAnalyticsStub();
      await renderScreen(<QuickVoiceQuota />, {
        di: createTestDi({ ports: { httpClient, analytics, logger: silentLogger } }),
        withLocalDate: true,
        withOverlay: true,
      });

      // When
      await fireEvent.press(await screen.findByRole('button', { name: /이번 달 다 썼어요/ }));

      // Then
      await waitFor(() =>
        expect(analytics.trackEvent).toHaveBeenCalledWith(
          'premium_gate_shown',
          expect.objectContaining({ feature: 'ai_parse', surface: 'add_todo_sheet' }),
        ),
      );
    });
  });
});
