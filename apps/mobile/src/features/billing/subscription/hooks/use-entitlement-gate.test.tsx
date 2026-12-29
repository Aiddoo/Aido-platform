import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import type { AccessTier } from '@aido/api/vocabulary';
import { PLAN_CATALOG } from '@aido/api/vocabulary';
import { ok } from '@src/core/errors/result';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { readStoredValue } from '@src/shared/storage/define-stored-value';
import { Button } from '@src/shared/ui';
import {
  createAnalyticsStub,
  createErrorReporterStub,
  createHttpClientStub,
  createMemoryObservableSyncStorage,
  createTestQueryClient,
  createTestDi,
  getTrackedEvents,
} from '@src/testing/core';
import { createPendingResponse } from '@src/testing/pending-response';
import { renderScreen, renderScreenHook } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import {
  createEntitlementSnapshot,
  createEntitlementSnapshotDto,
  createFeatureQuotaDto,
  createLimitApiError,
  ENTITLEMENT_NOW,
} from '../__tests__/entitlement.fixtures';
import { type EntitlementSnapshot, EntitlementPolicy } from '../domains/entitlement.model';
import { ENTITLEMENT_QUERY_KEYS } from '../queries/entitlement-query-keys';
import { upsellDismissalStoredValue } from '../schemas/upsell-dismissal-storage.schema';
import { useEntitlementGate } from './use-entitlement-gate';

const LIMIT_TITLE = '이번 달 AI 할 일 만들기를 다 썼어요';
const LENGTH_TITLE = '무료는 한 번에 3분까지 녹음해요';
const LENGTH_GUIDE = '프리미엄은 한 번에 30분까지 녹음해요';
const ALTERNATIVE_LABEL = '지금까지 정리하기';
const ACCOUNT_ID = 'account-1';
const USED_UP = { used: { AI_PARSE: PLAN_CATALOG.AI_PARSE.free } };

function AiParseGate({ error, onAlternative }: { error?: unknown; onAlternative: () => void }) {
  const gate = useEntitlementGate('AI_PARSE', { surface: 'add_todo_sheet' });

  return (
    <>
      <Button onPress={() => gate.promptIfBlocked()}>시작</Button>
      <Button
        onPress={() =>
          gate.promptIfBlocked({
            alternativeAction: { label: ALTERNATIVE_LABEL, onPress: onAlternative },
          })
        }
      >
        대안과 함께 시작
      </Button>
      <Button onPress={() => gate.promptIfBlockedError(error)}>서버 응답</Button>
      <Button onPress={() => gate.promptLimit({ title: LENGTH_TITLE, description: LENGTH_GUIDE })}>
        길이 한도
      </Button>
    </>
  );
}

/** 스냅샷을 비우면 한도를 아직 받는 중이다 */
async function renderGate(
  snapshot: EntitlementSnapshot | undefined,
  { error }: { error?: unknown } = {},
) {
  const analytics = createAnalyticsStub();
  const httpClient = createHttpClientStub();
  const entitlementsResponse = createPendingResponse(ok(createEntitlementSnapshotDto()));
  httpClient.get.mockReturnValue(entitlementsResponse.response);
  const syncStorage = createMemoryObservableSyncStorage();
  const onAlternative = jest.fn();
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  if (snapshot != null) {
    queryClient.setQueryData(ENTITLEMENT_QUERY_KEYS.snapshot(), snapshot);
    entitlementsResponse.settle();
  }
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: ACCOUNT_ID }));

  const { unmount } = await renderScreen(
    <AiParseGate error={error} onAlternative={onAlternative} />,
    {
      di: createTestDi({
        ports: {
          httpClient,
          analytics,
          errorReporter: createErrorReporterStub(),
          syncStorage,
          queryClient,
        },
      }),
      withLocalDate: true,
      withOverlay: true,
    },
  );

  return {
    analytics,
    queryClient,
    onAlternative,
    unmount,
    settleEntitlements: entitlementsResponse.settle,
    readDismissals: () => readStoredValue(syncStorage, upsellDismissalStoredValue, ACCOUNT_ID),
  };
}

describe('useEntitlementGate', () => {
  setupFakeTimersPerTest({ now: ENTITLEMENT_NOW, advanceTimers: true });

  it('버튼을 그린 뒤 마지막 횟수가 차감되면 이미 열린 화면에서도 안내한다', async () => {
    // Given
    const di = createTestDi();
    const key = ENTITLEMENT_QUERY_KEYS.snapshot();
    di.queryClient.setQueryData(key, createEntitlementSnapshot());
    const { result } = await renderScreenHook(
      () => useEntitlementGate('AI_PARSE', { surface: 'add_todo_sheet' }),
      { di, withLocalDate: true, withOverlay: true },
    );
    const { isBlocked } = result.current;
    expect(isBlocked()).toBe(false);

    // When
    di.queryClient.setQueryData(key, createEntitlementSnapshot(USED_UP));

    // Then
    expect(isBlocked()).toBe(true);
  });

  it.each([
    ['FREE', true],
    ['PREMIUM', false],
    ['ADMIN', false],
  ] as const satisfies readonly (readonly [AccessTier, boolean])[])(
    '무료 한도만큼 쓴 %s가 시작하면 프리미엄 안내를 띄우는지: %s',
    async (tier, isPromptShown) => {
      // Given
      const user = userEvent.setup();
      const { analytics } = await renderGate(createEntitlementSnapshot({ tier, ...USED_UP }));

      // When
      await user.press(screen.getByRole('button', { name: '시작' }));

      // Then
      const shownEvents = analytics.events.map(([eventName]) => eventName);
      expect(shownEvents).toEqual(
        isPromptShown ? ['limit_reached_shown', 'premium_gate_shown'] : [],
      );
    },
  );

  it('남은 횟수가 0이면 시작 전에 막힌 기능 시트를 띄우고 precheck로 한 번 기록한다', async () => {
    // Given
    const user = userEvent.setup();
    const { analytics } = await renderGate(createEntitlementSnapshot(USED_UP));

    // When
    await user.press(screen.getByRole('button', { name: '시작' }));

    // Then
    expect(await screen.findByText(LIMIT_TITLE)).toBeTruthy();
    expect(screen.getByRole('button', { name: '프리미엄 보기' })).toBeTruthy();
    expect(analytics.events).toContainEqual([
      'limit_reached_shown',
      {
        feature: 'ai_parse',
        surface: 'add_todo_sheet',
        trigger: 'precheck',
      },
    ]);
    expect(analytics.events).toContainEqual([
      'premium_gate_shown',
      {
        feature: 'ai_parse',
        surface: 'add_todo_sheet',
        presentation: 'sheet',
      },
    ]);
    expect(getTrackedEvents(analytics, 'premium_gate_shown')).toHaveLength(1);
  });

  it('프리미엄 보기를 두 번 눌러도 막힌 기능을 실은 페이월로 한 번만 간다', async () => {
    // Given
    const user = userEvent.setup();
    const { analytics } = await renderGate(createEntitlementSnapshot(USED_UP));
    await user.press(screen.getByRole('button', { name: '시작' }));
    const cta = await screen.findByRole('button', { name: '프리미엄 보기' });

    // When
    await user.press(cta);
    await user.press(cta);

    // Then
    await waitFor(() => expect(router.navigate).toHaveBeenCalledTimes(1));
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/paywall',
      params: { feature: 'AI_PARSE' },
    });
    expect(getTrackedEvents(analytics, 'premium_gate_cta_tapped')).toHaveLength(1);
    expect(getTrackedEvents(analytics, 'limit_reached_cta_tapped')).toHaveLength(1);
    expect(getTrackedEvents(analytics, 'premium_upsell_dismissed')).toHaveLength(0);
  });

  it('나중에를 누르면 오늘 닫은 것으로 남기고 같은 날 다시 막히면 토스트로만 알린다', async () => {
    // Given
    const user = userEvent.setup();
    const { analytics, readDismissals } = await renderGate(createEntitlementSnapshot(USED_UP));
    await user.press(screen.getByRole('button', { name: '시작' }));
    await user.press(await screen.findByRole('button', { name: '나중에' }));
    await waitFor(() =>
      expect(getTrackedEvents(analytics, 'premium_upsell_dismissed')).toHaveLength(1),
    );

    // When
    await user.press(screen.getByRole('button', { name: '시작' }));

    // Then
    expect(readDismissals().AI_PARSE).toBeDefined();
    expect(analytics.events.at(-1)).toEqual([
      'premium_gate_shown',
      {
        feature: 'ai_parse',
        surface: 'add_todo_sheet',
        presentation: 'toast',
      },
    ]);
    // HeroUI 토스트가 같은 내용을 누를 수 없는 한 벌로 더 그려 첫 번째를 누른다
    const [toastAction] = await screen.findAllByRole('button', { name: '프리미엄 보기' });
    expect(screen.queryByRole('button', { name: '나중에' })).toBeNull();
    expect(toastAction).toBeDefined();
    if (toastAction != null) {
      await user.press(toastAction);
    }
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/paywall',
      params: { feature: 'AI_PARSE' },
    });
    expect(analytics.events).toContainEqual([
      'premium_gate_cta_tapped',
      {
        feature: 'ai_parse',
        surface: 'add_todo_sheet',
        presentation: 'toast',
      },
    ]);
    expect(getTrackedEvents(analytics, 'premium_upsell_dismissed')).toHaveLength(1);
  });

  it('횟수와 다른 한도를 설명하는 안내는 토스트로 바뀌어도 초기화 날 대신 그 설명을 보인다', async () => {
    // Given
    const user = userEvent.setup();
    await renderGate(createEntitlementSnapshot(USED_UP));
    await user.press(screen.getByRole('button', { name: '길이 한도' }));
    await user.press(await screen.findByRole('button', { name: '나중에' }));

    // When
    await user.press(screen.getByRole('button', { name: '길이 한도' }));

    // Then
    expect(await screen.findByText(LENGTH_TITLE)).toBeTruthy();
    expect(screen.getByText(LENGTH_GUIDE)).toBeTruthy();
    expect(screen.queryByText(/번 생겨요/)).toBeNull();
  });

  it('프리미엄 때 한도보다 많이 쓴 기록이 있어도 시트의 사용 횟수는 한도를 넘지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    await renderGate(createEntitlementSnapshot({ used: { AI_PARSE: 120 } }));

    // When
    await user.press(screen.getByRole('button', { name: '시작' }));

    // Then
    expect(await screen.findByText('10 / 10회 사용')).toBeTruthy();
  });

  it('시트를 띄운 화면이 답 없이 사라지면 닫은 것으로 남기지 않는다', async () => {
    // Given
    const user = userEvent.setup();
    const { analytics, readDismissals, unmount } = await renderGate(
      createEntitlementSnapshot(USED_UP),
    );
    await user.press(screen.getByRole('button', { name: '시작' }));
    await screen.findByRole('button', { name: '나중에' });

    // When
    await unmount();

    // Then
    expect(readDismissals().AI_PARSE).toBeUndefined();
    expect(getTrackedEvents(analytics, 'premium_upsell_dismissed')).toHaveLength(0);
  });

  it('무료 대안이 있으면 오늘 닫았어도 대안을 주 버튼으로 둔 시트를 띄운다', async () => {
    // Given
    const user = userEvent.setup();
    const { onAlternative, analytics } = await renderGate(createEntitlementSnapshot(USED_UP));
    await user.press(screen.getByRole('button', { name: '시작' }));
    await user.press(await screen.findByRole('button', { name: '나중에' }));
    await waitFor(() =>
      expect(getTrackedEvents(analytics, 'premium_upsell_dismissed')).toHaveLength(1),
    );

    // When
    await user.press(screen.getByRole('button', { name: '대안과 함께 시작' }));
    await user.press(await screen.findByRole('button', { name: ALTERNATIVE_LABEL }));

    // Then
    await waitFor(() => expect(onAlternative).toHaveBeenCalledTimes(1));
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('서버가 AI_1303으로 막으면 같은 시트를 띄우고 받은 한도로 스냅샷을 바꾼다', async () => {
    // Given
    const user = userEvent.setup();
    const featureQuota = createFeatureQuotaDto('AI_PARSE', { used: PLAN_CATALOG.AI_PARSE.free });
    const error = createLimitApiError(ErrorCode.AI_1303, { charged: false, featureQuota });
    const { analytics, queryClient } = await renderGate(
      createEntitlementSnapshot({ used: { AI_PARSE: 2 } }),
      { error },
    );

    // When
    await user.press(screen.getByRole('button', { name: '서버 응답' }));

    // Then
    expect(await screen.findByText(LIMIT_TITLE)).toBeTruthy();
    const snapshot = queryClient.getQueryData<EntitlementSnapshot>(
      ENTITLEMENT_QUERY_KEYS.snapshot(),
    );
    expect(snapshot && EntitlementPolicy.findRemainingCount(snapshot, 'AI_PARSE')).toBe(0);
    expect(analytics.events).toContainEqual([
      'limit_reached_shown',
      {
        feature: 'ai_parse',
        surface: 'add_todo_sheet',
        trigger: 'server',
      },
    ]);
  });

  it('한도를 아직 받지 못했는데 서버가 막으면 무료로 보고 구독 안내 시트를 띄운다', async () => {
    // Given
    const user = userEvent.setup();
    const { settleEntitlements } = await renderGate(undefined, {
      error: createLimitApiError(ErrorCode.AI_1303),
    });

    // When
    await user.press(screen.getByRole('button', { name: '서버 응답' }));

    // Then
    expect(await screen.findByTestId('premium-upsell-sheet')).toBeTruthy();
    await act(async () => settleEntitlements());
  });

  it('한도가 아닌 오류는 부른 쪽에 맡긴다', async () => {
    // Given
    const user = userEvent.setup();
    const error = createLimitApiError(ErrorCode.AI_1302, undefined, 422);
    const { analytics } = await renderGate(createEntitlementSnapshot(), { error });

    // When
    await user.press(screen.getByRole('button', { name: '서버 응답' }));

    // Then
    expect(screen.queryByText(LIMIT_TITLE)).toBeNull();
    expect(analytics.events).toHaveLength(0);
  });
});
