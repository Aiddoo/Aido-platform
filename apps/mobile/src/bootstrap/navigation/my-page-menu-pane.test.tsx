import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import { createEntitlementSnapshotDto } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { PREMIUM_ME_EXAMPLES } from '@src/features/identity/user/__tests__/premium-access.fixtures';
import { createCurrentUserDto } from '@src/features/identity/user/__tests__/user.fixtures';
import { createMemoDto, createMemoListDto } from '@src/features/notes/memo/__tests__/memo.fixtures';
import { createInviteDto } from '@src/features/social/invite/__tests__/invite.fixtures';
import { MINUTE_MS } from '@src/shared/constants/time-units';
import { ThemeProvider } from '@src/shared/providers/theme-provider';
import {
  createAnalyticsStub,
  createAppIconGatewayStub,
  createHttpClientStub,
  createMemoryObservableSyncStorage,
  createTestDi,
  createTestQueryClient,
  getTrackedEvents,
  type TestDi,
} from '@src/testing/core';
import { pressTwiceInSameFrame } from '@src/testing/press';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { focusManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { MyPageMenuPane } from './my-page-menu-pane';

const NOW = new Date('2026-11-24T01:00:00.000Z');
const ACTIVE_IMPORT_PATH = 'v1/todo-imports/active';
/** 앱 조회 캐시의 기본 신선 시간(`create-app-query-client`)과 같게 둬 운영처럼 센다 */
const APP_DEFAULT_STALE_TIME_MS = 5 * MINUTE_MS;

function createMenuDi() {
  const httpClient = createHttpClientStub();
  // 진행 중인 가져오기만 답하고, 다른 칸의 조회는 이 테스트와 상관없어 받는 중으로 둔다
  httpClient.get.mockImplementation((path) =>
    path === ACTIVE_IMPORT_PATH
      ? Promise.resolve(ok({ todoImport: null }))
      : new Promise<never>(() => undefined),
  );
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: APP_DEFAULT_STALE_TIME_MS } },
  });
  return { httpClient, di: createTestDi({ ports: { httpClient, queryClient } }) };
}

async function renderMenu(di: TestDi) {
  const rendered = await renderScreen(
    <ThemeProvider
      syncStorage={createMemoryObservableSyncStorage()}
      appIcon={createAppIconGatewayStub()}
    >
      <MyPageMenuPane />
    </ThemeProvider>,
    { di, withLocalDate: true, withOverlay: true },
  );
  await screen.findByText('캘린더 일정 가져오기');
  return rendered;
}

function countActiveImportRequests(httpClient: ReturnType<typeof createHttpClientStub>) {
  return httpClient.get.mock.calls.filter(([path]) => path === ACTIVE_IMPORT_PATH).length;
}

async function moveAppToBackgroundFor(durationMs: number) {
  await act(async () => focusManager.setFocused(false));
  await act(() => jest.advanceTimersByTimeAsync(durationMs));
  await act(async () => focusManager.setFocused(true));
  await act(() => jest.advanceTimersByTimeAsync(0));
}

/** 다음 누름이 앞 누름의 연타로 묶이지 않을 만큼 지난 시간 */
const AFTER_TAP_GUARD_MS = 1_000;

/** 메뉴에 보이는 글과 그 줄이 여는 주소. 메뉴를 옮기거나 합쳐도 한 줄도 빠지면 안 된다 */
const MENU_DESTINATIONS = [
  ['마이테스터', '/settings/profile'],
  [/친구 초대/, '/friends/invite'],
  ['친구 관리', '/friends'],
  ['차단한 사용자', '/settings/blocked-users'],
  ['달성 배지', '/achievements'],
  ['AI 리포트', '/reports'],
  ['알림 설정', '/settings/notifications'],
  ['카테고리 관리', '/settings/category-settings'],
  ['캘린더 일정 가져오기', '/todo-import'],
  ['화면 테마', '/settings/theme'],
  ['글꼴 크기', '/settings/font-size'],
  ['언어', '/settings/language'],
  ['녹음', '/settings/voice-storage'],
  ['구독 관리', '/settings/subscription'],
  ['앱 아이콘', '/settings/app-icon'],
  ['새로운 기능', '/whats-new/releases'],
  ['문의하기', '/settings/inquiry'],
  ['약관 및 정책', '/settings/terms'],
  ['탈퇴하기', '/settings/delete-account'],
] as const;

describe('MyPageMenuPane', () => {
  setupFakeTimersPerTest({ now: NOW, advanceTimers: true });

  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it.each(['FREE', 'PREMIUM'] as const)('%s 회원은 모든 메뉴를 열 수 있다', async (tier) => {
    // Given
    const responses: Record<string, unknown> = {
      'v1/auth/me': createCurrentUserDto({ name: '마이테스터', isPremium: tier === 'PREMIUM' }),
      'v1/entitlements': createEntitlementSnapshotDto({ tier }),
      'v1/invites/availability': { enabled: true },
      'v1/invites/me': createInviteDto(),
    };
    const httpClient = createHttpClientStub();
    // 줄 옆에 붙는 값의 조회는 이 테스트와 상관없어 받는 중으로 둔다
    httpClient.get.mockImplementation((path) =>
      path in responses
        ? Promise.resolve(ok(responses[path]))
        : new Promise<never>(() => undefined),
    );
    await renderMenu(createTestDi({ ports: { httpClient } }));
    await screen.findByTestId('mypage-invite-card');

    // When
    for (const [label] of MENU_DESTINATIONS) {
      await fireEvent.press(screen.getByText(label));
      await act(() => jest.advanceTimersByTimeAsync(AFTER_TAP_GUARD_MS));
    }

    // Then
    expect(jest.mocked(router.push).mock.calls.map(([href]) => href)).toEqual(
      MENU_DESTINATIONS.map(([, href]) => href),
    );
  });

  it.each([
    { tier: 'FREE', isShown: true },
    { tier: 'PREMIUM', isShown: false },
  ] as const)(
    '$tier 회원의 메뉴에 프리미엄 보기가 보이는가: $isShown',
    async ({ tier, isShown }) => {
      // Given
      const responses: Record<string, unknown> = {
        'v1/auth/me': createCurrentUserDto({ isPremium: tier === 'PREMIUM' }),
        'v1/entitlements': createEntitlementSnapshotDto({ tier }),
      };
      const httpClient = createHttpClientStub();
      httpClient.get.mockImplementation((path) =>
        path in responses
          ? Promise.resolve(ok(responses[path]))
          : new Promise<never>(() => undefined),
      );

      // When
      await renderMenu(createTestDi({ ports: { httpClient } }));
      await waitFor(() =>
        expect(httpClient.get).toHaveBeenCalledWith('v1/entitlements', expect.anything()),
      );
      await act(() => jest.advanceTimersByTimeAsync(0));

      // Then
      expect(screen.queryAllByRole('button', { name: '프리미엄 보기' })).toHaveLength(
        isShown ? 1 : 0,
      );
    },
  );

  it('결제가 확인되지 않은 회원은 구독 관리 줄에서 결제를 확인하라고 안내한다', async () => {
    // Given
    const responses: Record<string, unknown> = {
      'v1/auth/me': PREMIUM_ME_EXAMPLES.billingGrace,
      'v1/entitlements': createEntitlementSnapshotDto({ tier: 'PREMIUM' }),
    };
    const httpClient = createHttpClientStub();
    // 다른 칸의 조회는 이 테스트와 상관없어 받는 중으로 둔다
    httpClient.get.mockImplementation((path) =>
      path in responses
        ? Promise.resolve(ok(responses[path]))
        : new Promise<never>(() => undefined),
    );

    // When
    await renderMenu(createTestDi({ ports: { httpClient } }));

    // Then
    expect(await screen.findByText('결제를 확인해주세요')).toBeOnTheScreen();
  });

  describe('캘린더 일정 가져오기 줄의 진행 중 조회', () => {
    it('메뉴를 처음 그리면 한 번 묻는다', async () => {
      // Given
      const { httpClient, di } = createMenuDi();

      // When
      await renderMenu(di);

      // Then
      await waitFor(() => expect(countActiveImportRequests(httpClient)).toBe(1));
    });

    it('신선한 동안 메뉴를 다시 마운트해도 더 묻지 않는다', async () => {
      // Given
      const { httpClient, di } = createMenuDi();
      const { unmount } = await renderMenu(di);
      await waitFor(() => expect(countActiveImportRequests(httpClient)).toBe(1));
      await unmount();
      await act(() => jest.advanceTimersByTimeAsync(MINUTE_MS));

      // When
      await renderMenu(di);
      await act(() => jest.advanceTimersByTimeAsync(0));

      // Then
      expect(countActiveImportRequests(httpClient)).toBe(1);
    });

    it('신선한 동안 앱이 뒤로 갔다 돌아와도 더 묻지 않는다', async () => {
      // Given
      const { httpClient, di } = createMenuDi();
      await renderMenu(di);
      await waitFor(() => expect(countActiveImportRequests(httpClient)).toBe(1));

      // When
      await moveAppToBackgroundFor(MINUTE_MS);

      // Then
      expect(countActiveImportRequests(httpClient)).toBe(1);
    });

    it('오래 뒤로 갔다 돌아와도 많아야 한 번 더 묻는다', async () => {
      // Given
      const { httpClient, di } = createMenuDi();
      await renderMenu(di);
      await waitFor(() => expect(countActiveImportRequests(httpClient)).toBe(1));

      // When
      await moveAppToBackgroundFor(10 * MINUTE_MS);

      // Then
      expect(countActiveImportRequests(httpClient)).toBeLessThanOrEqual(2);
    });
  });

  describe('캘린더 일정 가져오기 줄의 입구', () => {
    it('같은 프레임에 두 번 눌러도 마이 탭 메뉴에서 들어왔다고 한 번 센다', async () => {
      // Given
      const httpClient = createHttpClientStub();
      // 이 테스트는 누름만 보므로 줄의 값 조회는 받는 중으로 둔다
      httpClient.get.mockImplementation(() => new Promise<never>(() => undefined));
      const analytics = createAnalyticsStub();
      await renderMenu(createTestDi({ ports: { httpClient, analytics } }));

      // When
      await pressTwiceInSameFrame(screen.getByText('캘린더 일정 가져오기'));

      // Then
      expect(router.push).toHaveBeenCalledTimes(1);
      expect(getTrackedEvents(analytics, 'todo_import_entry_tapped')).toEqual([
        { source: 'mypage' },
      ]);
    });
  });

  describe('메모 내보내기 줄', () => {
    async function renderMenuWithMemos(items: ReturnType<typeof createMemoDto>[]) {
      const httpClient = createHttpClientStub();
      const responses: Record<string, unknown> = {
        'v1/auth/me': createCurrentUserDto(),
        'v1/memos': createMemoListDto(items),
      };
      // 다른 칸의 조회는 이 테스트와 상관없어 받는 중으로 둔다
      httpClient.get.mockImplementation((path) =>
        path in responses
          ? Promise.resolve(ok(responses[path]))
          : new Promise<never>(() => undefined),
      );
      await renderMenu(createTestDi({ ports: { httpClient } }));
      await waitFor(() =>
        expect(httpClient.get).toHaveBeenCalledWith('v1/memos', expect.anything()),
      );
      await act(() => jest.advanceTimersByTimeAsync(0));
    }

    it('메모가 있으면 보인다', async () => {
      // When
      await renderMenuWithMemos([createMemoDto()]);

      // Then
      expect(screen.getByText('메모 내보내기')).toBeOnTheScreen();
    });

    it('메모가 없으면 보이지 않는다', async () => {
      // When
      await renderMenuWithMemos([]);

      // Then
      expect(screen.queryByText('메모 내보내기')).toBeNull();
    });
  });
});
