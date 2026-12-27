import { ok } from '@src/core/errors/result';
import type { PushPermissionResponse } from '@src/core/ports/push-notification-gateway';
import { activationProgressStoredValue } from '@src/features/device/activation/schemas/activation-progress-storage.schema';
import { createAuthSessionStoreStub } from '@src/features/identity/auth/__tests__/create-auth-session-store-stub';
import {
  createCurrentUserDto,
  createUser,
} from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { TODO_QUERY_KEYS } from '@src/features/planning/todo/queries/todo-query-keys';
import { DAY_MS, MINUTE_MS } from '@src/shared/constants/time-units';
import { getNowInstant } from '@src/shared/date/clock';
import { fromEpochMs, type Instant, toEpochMs, toInstant } from '@src/shared/date/instant';
import { writeStoredValue } from '@src/shared/storage/define-stored-value';
import {
  createAppLifecycleGatewayStub,
  createHttpClientStub,
  createMemoryObservableSyncStorage,
  createPushNotificationGatewayStub,
  createTestQueryClient,
  setupFakeTimersPerTest,
  createTestDi,
} from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { act, waitFor } from '@testing-library/react-native';

import { createPushPermissionResponse } from '../__tests__/notification.fixtures';
import { PUSH_PERMISSION_QUERY_KEYS } from '../queries/push-permission-query-keys';
import {
  createPushOnboardingGuardStore,
  type PushOnboardingGuardState,
} from '../stores/push-onboarding-guard.store';
import {
  useMarkPushOnboardingGuardRendered,
  usePushOnboardingGuardState,
} from './use-push-onboarding-guard';

const USER_ID = createUser().id;

function createStorageWithFirstTodo(firstTodoCreatedAt: Instant | null) {
  const syncStorage = createMemoryObservableSyncStorage();
  writeStoredValue(
    syncStorage,
    activationProgressStoredValue,
    { todoCreatedAt: firstTodoCreatedAt, activatedAt: null },
    USER_ID,
  );
  return syncStorage;
}

async function renderGuardState(getPermission: () => Promise<PushPermissionResponse>) {
  const guardStore = createPushOnboardingGuardStore();
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  // 방금 가입해 첫 할 일까지 적었다
  const syncStorage = createStorageWithFirstTodo(getNowInstant());
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ createdAt: getNowInstant() }));
  const pushNotification = createPushNotificationGatewayStub();
  pushNotification.getPermission.mockImplementation(getPermission);

  const hook = await renderScreenHook(
    () => {
      useMarkPushOnboardingGuardRendered();
      return usePushOnboardingGuardState();
    },
    {
      di: createTestDi({
        ports: { syncStorage, pushNotification, queryClient },
        seeds: {
          authSessionStore: createAuthSessionStoreStub('authenticated'),
          pushOnboardingGuardStore: guardStore,
        },
      }),
      withLocalDate: true,
    },
  );
  return { ...hook, guardStore };
}

describe('usePushOnboardingGuardState — 다른 자동 화면이 기다리는 신호', () => {
  it('권한을 읽기 전에는 pending이라 다른 화면이 알림 화면보다 앞서지 않는다', async () => {
    // When
    const { result } = await renderGuardState(() => new Promise(() => undefined));

    // Then
    expect(result.current).toBe('pending');
  });

  it('첫 할 일을 적은 사람이 아직 답하지 않았으면 알림 화면 차례라 open이다', async () => {
    // When
    const { result } = await renderGuardState(async () =>
      createPushPermissionResponse({ status: 'undetermined', canAskAgain: true }),
    );

    // Then
    await waitFor(() => expect(result.current).toBe('open'));
  });

  it('알림을 이미 허용했으면 closed라 다른 화면이 열릴 수 있다', async () => {
    // When
    const { result } = await renderGuardState(async () => createPushPermissionResponse());

    // Then
    await waitFor(() => expect(result.current).toBe('closed'));
  });

  it('권한을 읽지 못하면 알림 화면을 띄울 수 없으므로 closed다', async () => {
    // When
    const { result } = await renderGuardState(async () => {
      throw new Error('permission unavailable');
    });

    // Then
    await waitFor(() => expect(result.current).toBe('closed'));
  });

  it('권한을 읽지 못한 뒤 다시 읽는 동안에도 closed로 남아 열린 화면이 흔들리지 않는다', async () => {
    // Given
    const getPermission = jest
      .fn<Promise<PushPermissionResponse>, []>()
      .mockRejectedValueOnce(new Error('permission unavailable'))
      .mockReturnValue(new Promise(() => undefined));
    const { result, queryClient } = await renderGuardState(getPermission);
    await waitFor(() => expect(result.current).toBe('closed'));

    // When
    await act(async () => {
      queryClient.refetchQueries().catch(() => undefined);
    });

    // Then
    expect(getPermission).toHaveBeenCalledTimes(2);
    expect(result.current).toBe('closed');
  });

  it('guard가 사라지면 다시 pending이 되어 남은 판정으로 화면을 열지 않는다', async () => {
    // Given
    const { result, unmount, guardStore } = await renderGuardState(async () =>
      createPushPermissionResponse({ status: 'undetermined', canAskAgain: true }),
    );
    await waitFor(() => expect(result.current).toBe('open'));

    // When
    await unmount();

    // Then
    expect(guardStore.getSnapshot()).toBe('pending');
  });
});

// 창이 끝나는 때가 자정이면 날짜도 함께 바뀌어 다시 그린다. 서울과 UTC 모두 한낮·새벽인 시각을 쓴다
const SIGNED_UP_AT = '2026-11-08T03:00:00.000Z';
// 첫 할 일 뒤의 창(1일)이 끝나기 3분 전
const NOW = Date.parse('2026-11-09T02:57:00.000Z');

async function renderGuard() {
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(
    USER_QUERY_KEYS.me(),
    createUser({ createdAt: toInstant(SIGNED_UP_AT) }),
  );
  queryClient.setQueryData(PUSH_PERMISSION_QUERY_KEYS.current(), {
    status: 'NOT_DETERMINED',
    canAskAgain: true,
  });
  const appLifecycle = createAppLifecycleGatewayStub();
  // 권한은 화면을 열 때마다 다시 읽어 기기도 아직 묻지 않은 상태로 둔다
  const pushNotification = createPushNotificationGatewayStub();
  pushNotification.getPermission.mockResolvedValue({
    status: 'undetermined',
    canAskAgain: true,
    iosStatus: null,
  });
  let renderCount = 0;
  const hook = await renderScreenHook(
    () => {
      renderCount += 1;
      return useMarkPushOnboardingGuardRendered();
    },
    {
      di: createTestDi({
        ports: {
          syncStorage: createStorageWithFirstTodo(toInstant(SIGNED_UP_AT)),
          appLifecycle,
          pushNotification,
          queryClient,
        },
        seeds: { authSessionStore: createAuthSessionStoreStub('authenticated') },
      }),
      withLocalDate: true,
    },
  );
  return { ...hook, appLifecycle, getRenderCount: () => renderCount };
}

describe('useMarkPushOnboardingGuardRendered — 첫 할 일 뒤의 창', () => {
  setupFakeTimersPerTest({ now: NOW });

  it('분이 바뀌어도 다시 그리지 않다가 창이 끝나는 순간에 한 번 닫힌다', async () => {
    // Given
    const { result, getRenderCount } = await renderGuard();
    expect(result.current).toBe(true);
    const rendersBeforeTicks = getRenderCount();

    // When
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2 * MINUTE_MS);
    });

    // Then
    expect(result.current).toBe(true);
    expect(getRenderCount()).toBe(rendersBeforeTicks);

    // When
    await act(async () => {
      await jest.advanceTimersByTimeAsync(MINUTE_MS);
    });

    // Then
    expect(result.current).toBe(false);
  });

  it('창이 끝나면 앱으로 돌아와도 더 다시 그리지 않는다', async () => {
    // Given
    const { result, appLifecycle, getRenderCount } = await renderGuard();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3 * MINUTE_MS);
    });
    expect(result.current).toBe(false);
    const rendersAfterWindow = getRenderCount();

    // When
    await act(async () => appLifecycle.emit('background'));
    await act(async () => appLifecycle.emit('active'));

    // Then
    expect(getRenderCount()).toBe(rendersAfterWindow);
  });
});

describe('usePushOnboardingGuardState — 알림 권한을 이미 답한 사용자', () => {
  setupFakeTimersPerTest({ now: NOW });

  it.each(['granted', 'denied'] as const)(
    '기기 권한이 %s이면 내 정보·권한을 읽기 전 첫 렌더부터 한 번도 열지 않는다',
    async (status) => {
      // Given
      const httpClient = createHttpClientStub();
      httpClient.get.mockImplementation(async () =>
        ok(createCurrentUserDto({ createdAt: SIGNED_UP_AT })),
      );
      const pushNotification = createPushNotificationGatewayStub();
      pushNotification.getPermission.mockResolvedValue({
        status,
        canAskAgain: false,
        iosStatus: null,
      });
      const renderedStates: PushOnboardingGuardState[] = [];

      // When
      const { queryClient } = await renderScreenHook(
        () => {
          useMarkPushOnboardingGuardRendered();
          const state = usePushOnboardingGuardState();
          renderedStates.push(state);
          return state;
        },
        {
          di: createTestDi({
            ports: {
              httpClient,
              syncStorage: createStorageWithFirstTodo(toInstant(SIGNED_UP_AT)),
              pushNotification,
            },
            seeds: { authSessionStore: createAuthSessionStoreStub('authenticated') },
          }),
          withLocalDate: true,
        },
      );
      await waitFor(() => {
        expect(queryClient.getQueryData(USER_QUERY_KEYS.me())).toBeDefined();
        expect(queryClient.getQueryData(PUSH_PERMISSION_QUERY_KEYS.current())).toBeDefined();
      });

      // Then
      await waitFor(() => expect(renderedStates.at(-1)).toBe('closed'));
      expect(renderedStates[0]).toBe('pending');
      expect(renderedStates).not.toContain('open');
    },
  );
});

describe('usePushOnboardingGuardState — 할 일을 적지 않은 사람', () => {
  async function renderWithoutFirstTodo({
    signedUpAt,
    hasTodo,
    isOverviewReadable = true,
  }: {
    signedUpAt: Instant;
    hasTodo: boolean;
    isOverviewReadable?: boolean;
  }) {
    const queryClient = createTestQueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    });
    queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ createdAt: signedUpAt }));
    const httpClient = createHttpClientStub();
    httpClient.get.mockImplementation(async () =>
      isOverviewReadable
        ? ok({ hasTodo, hasCompletedTodo: false, hasActiveRepeat: false })
        : Promise.reject(new Error('overview unavailable')),
    );
    const pushNotification = createPushNotificationGatewayStub();
    pushNotification.getPermission.mockResolvedValue(
      createPushPermissionResponse({ status: 'undetermined', canAskAgain: true }),
    );
    const syncStorage = createStorageWithFirstTodo(null);
    const hook = await renderScreenHook(
      () => {
        useMarkPushOnboardingGuardRendered();
        return usePushOnboardingGuardState();
      },
      {
        di: createTestDi({
          ports: { httpClient, syncStorage, pushNotification, queryClient },
          seeds: { authSessionStore: createAuthSessionStoreStub('authenticated') },
        }),
        withLocalDate: true,
      },
    );
    return { ...hook, httpClient, syncStorage };
  }

  it('가입한 날에는 열지 않고 할 일 기록도 묻지 않다가, 첫 할 일을 적으면 연다', async () => {
    // Given
    const { result, httpClient, syncStorage } = await renderWithoutFirstTodo({
      signedUpAt: getNowInstant(),
      hasTodo: false,
    });
    await waitFor(() => expect(result.current).toBe('closed'));
    expect(httpClient.get).not.toHaveBeenCalledWith('v1/todos/overview', expect.anything());

    // When
    await act(async () =>
      writeStoredValue(
        syncStorage,
        activationProgressStoredValue,
        { todoCreatedAt: getNowInstant(), activatedAt: null },
        USER_ID,
      ),
    );

    // Then
    await waitFor(() => expect(result.current).toBe('open'));
  });

  it.each([
    ['할 일이 하나도 없으면 연다', { hasTodo: false }, 'open'],
    ['다른 기기나 전에 적은 할 일이 있으면 열지 않는다', { hasTodo: true }, 'closed'],
    [
      '할 일이 있는지 읽지 못하면 열지 않는다',
      { hasTodo: false, isOverviewReadable: false },
      'closed',
    ],
  ] as const)('다른 날 다시 왔을 때 %s', async (_label, overview, expected) => {
    // Given
    const signedUpAt = fromEpochMs(toEpochMs(getNowInstant()) - 2 * DAY_MS);

    // When
    const { result, queryClient } = await renderWithoutFirstTodo({ signedUpAt, ...overview });

    // Then
    await waitFor(() =>
      expect(queryClient.getQueryState(TODO_QUERY_KEYS.overview())?.fetchStatus).toBe('idle'),
    );
    await waitFor(() => expect(result.current).toBe(expected));
  });
});
