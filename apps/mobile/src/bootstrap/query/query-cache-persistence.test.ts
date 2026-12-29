import { createParentTodo } from '@src/features/planning/todo/__tests__/sub-todo.fixtures';
import type { DailyCompletionsResult } from '@src/features/planning/todo/domains/daily-completions.model';
import type { TodoListResult } from '@src/features/planning/todo/domains/todo-list.model';
import { syncDailyCompletionWithList } from '@src/features/planning/todo/queries/todo-cache';
import { TODO_QUERY_KEYS } from '@src/features/planning/todo/queries/todo-query-keys';
import { PERSISTED_QUERY_OPTIONS } from '@src/shared/constants/query-persistence';
import { SECOND_MS } from '@src/shared/constants/time-units';
import {
  createMemorySyncStorage,
  createTestQueryClient,
  seedQueryCacheStorage,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import type { QueryClient } from '@tanstack/react-query';
import {
  persistQueryClientRestore,
  persistQueryClientSave,
  persistQueryClientSubscribe,
} from '@tanstack/react-query-persist-client';
import { z } from 'zod';

import { PERSISTED_QUERY_SCHEMAS } from './persisted-query-schemas';
import {
  createQueryCacheBuster,
  createQueryCacheStorage,
  createQueryPersistOptions,
  QUERY_CACHE_STORAGE_KEY,
  removePlaintextQueryCache,
  shouldPersistQuery,
} from './query-cache-persistence';

const createClient = () => createTestQueryClient();

const TEST_SCHEMAS = [{ queryKey: ['opted'], schema: z.unknown() }];

const queryOf = (client: QueryClient, queryKey: readonly unknown[]) => {
  const query = client.getQueryCache().find({ queryKey, exact: true });
  if (query == null) {
    throw new Error('query not found');
  }
  return query;
};

describe('createQueryCacheStorage', () => {
  it('주인이 정해지기 전에는 캐시를 쓰지도 읽지도 않는다', () => {
    // Given
    const storage = createQueryCacheStorage(createMemorySyncStorage());

    // When
    seedQueryCacheStorage(storage, '캐시');

    // Then
    expect(storage.readSnapshot()).toBeNull();
  });

  it('주인이 바뀌면 이전 사용자의 캐시를 지워 새 사용자에게 복원하지 않는다', () => {
    // Given
    const backing = createMemorySyncStorage();
    const storage = createQueryCacheStorage(backing);
    storage.setOwner('user-1');
    seedQueryCacheStorage(storage, 'user-1 캐시');

    // When
    storage.setOwner('user-2');

    // Then
    expect(storage.readSnapshot()).toBeNull();
    storage.setOwner('user-1');
    expect(storage.readSnapshot()).toBeNull();
  });

  it('같은 주인을 다시 정하면 저장한 캐시를 그대로 둔다', () => {
    // Given
    const storage = createQueryCacheStorage(createMemorySyncStorage());
    storage.setOwner('user-1');
    seedQueryCacheStorage(storage, '내 캐시');

    // When
    storage.setOwner('user-1');

    // Then
    expect(storage.readSnapshot()).toContain('"buster":"내 캐시"');
  });

  it('비우면 캐시와 주인을 함께 지워 늦게 도착한 저장도 버린다', () => {
    // Given
    const storage = createQueryCacheStorage(createMemorySyncStorage());
    storage.setOwner('user-1');
    seedQueryCacheStorage(storage, '내 캐시');

    // When
    storage.clear();
    seedQueryCacheStorage(storage, '로그아웃 뒤 저장');

    // Then
    expect(storage.readSnapshot()).toBeNull();
  });

  it.each([
    ['비우면', (storage: ReturnType<typeof createQueryCacheStorage>) => storage.clear()],
    [
      '주인이 바뀌면',
      (storage: ReturnType<typeof createQueryCacheStorage>) => storage.setOwner('user-2'),
    ],
  ])('%s 이전 주인이 남긴 다른 키까지 인스턴스를 통째로 비운다', (_case, act) => {
    // Given
    const backing = createMemorySyncStorage();
    const storage = createQueryCacheStorage(backing);
    storage.setOwner('user-1');
    seedQueryCacheStorage(storage, '내 캐시');
    backing.set('aido.query-cache.legacy:user-1', '옛 키로 남은 캐시');

    // When
    act(storage);

    // Then
    expect(backing.keys().filter((key) => key.includes('user-1'))).toEqual([]);
  });
});

describe('removePlaintextQueryCache', () => {
  it('평문 저장소에 남은 사용자별 캐시와 주인만 지우고 다른 설정은 남긴다', () => {
    // Given
    const plaintext = createMemorySyncStorage();
    plaintext.set(QUERY_CACHE_STORAGE_KEY, '평문 캐시');
    plaintext.set(`${QUERY_CACHE_STORAGE_KEY}:user-1`, '평문 캐시');
    plaintext.set(`${QUERY_CACHE_STORAGE_KEY}:user-2`, '다른 사용자 평문 캐시');
    plaintext.set('aido.query-cache.owner', 'user-1');
    plaintext.set('aido_activation_v1:user-1:campaign', '{}');

    // When
    removePlaintextQueryCache(plaintext);

    // Then
    expect(plaintext.keys()).toEqual(['aido_activation_v1:user-1:campaign']);
  });
});

describe('shouldPersistQuery', () => {
  it('opt-in한 성공 조회만 저장한다', () => {
    // Given
    const client = createClient();
    client.getQueryCache().build(client, { queryKey: ['opted'], ...PERSISTED_QUERY_OPTIONS });
    client.setQueryData(['opted'], { value: 1 });
    client.setQueryData(['plain'], { value: 1 });

    // When
    const decisions = [['opted'], ['plain']].map((key) => shouldPersistQuery(queryOf(client, key)));

    // Then
    expect(decisions).toEqual([true, false]);
  });

  it('opt-in했어도 실패했거나 아직 받는 중인 조회는 저장하지 않는다', async () => {
    // Given
    const client = createClient();
    await client
      .query({
        queryKey: ['failed'],
        queryFn: () => Promise.reject(new Error('boom')),
        ...PERSISTED_QUERY_OPTIONS,
      })
      .catch(() => undefined);
    client.getQueryCache().build(client, { queryKey: ['pending'], ...PERSISTED_QUERY_OPTIONS });

    // When
    const decisions = [['failed'], ['pending']].map((key) =>
      shouldPersistQuery(queryOf(client, key)),
    );

    // Then
    expect(decisions).toEqual([false, false]);
  });
});

describe('createQueryPersistOptions', () => {
  setupFakeTimersPerTest();

  const saveAndRestore = async (savedBuster: string, restoringBuster: string) => {
    const storage = createQueryCacheStorage(createMemorySyncStorage());
    storage.setOwner('user-1');
    const source = createClient();
    source.getQueryCache().build(source, { queryKey: ['opted'], ...PERSISTED_QUERY_OPTIONS });
    source.setQueryData(['opted'], { savedAt: '2026-11-02T00:00:00.000Z' });
    await persistQueryClientSave({
      queryClient: source,
      ...createQueryPersistOptions({ storage, buster: savedBuster, schemas: TEST_SCHEMAS }),
    });
    await jest.runAllTimersAsync();

    const target = createClient();
    await persistQueryClientRestore({
      queryClient: target,
      ...createQueryPersistOptions({ storage, buster: restoringBuster, schemas: TEST_SCHEMAS }),
    });
    return target.getQueryData(['opted']);
  };

  const subscribeCountingStorage = () => {
    const backing = createMemorySyncStorage();
    const storage = createQueryCacheStorage(backing);
    storage.setOwner('user-1');
    const countCacheWrites = () =>
      backing.set.mock.calls.filter(([key]) => key.startsWith(`${QUERY_CACHE_STORAGE_KEY}:`))
        .length;
    const client = createClient();
    client.getQueryCache().build(client, { queryKey: ['opted'], ...PERSISTED_QUERY_OPTIONS });
    client.setQueryData(['opted'], { version: 0 });
    const options = createQueryPersistOptions({ storage, buster: 'b', schemas: TEST_SCHEMAS });
    const unsubscribe = persistQueryClientSubscribe({ queryClient: client, ...options });
    return { backing, client, storage, countCacheWrites, options, unsubscribe };
  };

  it('저장 대상이 그대로면 다른 조회를 3초마다 1분 폴링해도 처음 한 번만 쓴다', async () => {
    // Given
    const { client, countCacheWrites, unsubscribe } = subscribeCountingStorage();

    // When
    for (let poll = 0; poll < 20; poll += 1) {
      await client.query({
        queryKey: ['polled'],
        queryFn: async () => ({ poll }),
        staleTime: 0,
      });
      await jest.advanceTimersByTimeAsync(3 * SECOND_MS);
    }

    // Then
    expect(countCacheWrites()).toBe(1);
    unsubscribe();
  });

  it('백그라운드 전환 때 변경된 조회만 새 스냅샷을 만들고 제거도 반영한다', async () => {
    // Given
    const { client, storage, countCacheWrites, options, unsubscribe } = subscribeCountingStorage();
    await persistQueryClientSave({ queryClient: client, ...options });
    options.flush();

    // When
    client.setQueryData(['polled'], '관심 없는 변경');
    options.flush();
    client.setQueryData(['opted'], { version: 1 });
    options.flush();
    client.removeQueries({ queryKey: ['opted'] });
    options.flush();

    // Then
    expect(countCacheWrites()).toBe(3);
    expect(storage.readSnapshot()).toContain('"queries":[]');
    unsubscribe();
  });

  it('저장 실패 뒤 같은 내용을 다시 받으면 저장을 재시도한다', async () => {
    // Given
    const { backing, client, storage, options, unsubscribe } = subscribeCountingStorage();
    backing.set.mockImplementationOnce(() => {
      throw new Error('기기 저장 공간 부족');
    });
    await persistQueryClientSave({ queryClient: client, ...options });
    options.flush();

    // When
    await persistQueryClientSave({ queryClient: client, ...options });
    options.flush();

    // Then
    expect(storage.readSnapshot()).toContain('"version":0');
    unsubscribe();
  });

  it('캐시를 비우고 같은 사용자가 돌아오면 같은 조회도 다시 저장한다', async () => {
    // Given
    const { client, storage, options, unsubscribe } = subscribeCountingStorage();
    await persistQueryClientSave({ queryClient: client, ...options });
    options.flush();
    storage.clear();

    // When
    storage.setOwner('user-1');
    await persistQueryClientSave({ queryClient: client, ...options });
    options.flush();

    // Then
    expect(storage.readSnapshot()).toContain('"version":0');
    unsubscribe();
  });

  it('저장이 밀린 채 주인이 바뀌면 새 사용자의 캐시로 쓰지 않는다', async () => {
    // Given
    const { client, storage, unsubscribe } = subscribeCountingStorage();
    client.setQueryData(['opted'], { version: 1 });
    client.setQueryData(['opted'], { version: 2 });

    // When
    storage.setOwner('user-2');
    await jest.advanceTimersByTimeAsync(5 * SECOND_MS);

    // Then
    expect(storage.readSnapshot()).toBeNull();
    unsubscribe();
  });

  it('저장이 밀린 채 로그아웃했다가 같은 사용자가 돌아와도 이전 캐시를 쓰지 않는다', async () => {
    // Given
    const { client, storage, options, unsubscribe } = subscribeCountingStorage();
    client.setQueryData(['opted'], { version: 1 });
    client.setQueryData(['opted'], { version: 2 });

    // When
    storage.clear();
    storage.setOwner('user-1');
    options.flush();
    await jest.advanceTimersByTimeAsync(0);

    // Then
    expect(storage.readSnapshot()).toBeNull();
    unsubscribe();
  });

  it('구독을 끝내고 저장을 취소하면 예약한 쓰기가 실행되지 않는다', async () => {
    // Given
    const { client, countCacheWrites, options, unsubscribe } = subscribeCountingStorage();
    client.setQueryData(['opted'], { version: 1 });

    // When
    unsubscribe();
    options.cancel();
    await jest.advanceTimersByTimeAsync(5 * SECOND_MS);

    // Then
    expect(countCacheWrites()).toBe(0);
  });

  it('앱이 뒤로 갈 때 flush하면 미뤄 둔 마지막 상태를 기다리지 않고 쓴다', async () => {
    // Given
    const { client, storage, options, unsubscribe } = subscribeCountingStorage();
    client.setQueryData(['opted'], { version: 1 });
    await jest.advanceTimersByTimeAsync(0);
    client.setQueryData(['opted'], { version: 2 });

    // When
    options.flush();
    await jest.advanceTimersByTimeAsync(0);

    // Then
    expect(storage.readSnapshot()).toContain('"version":2');
    unsubscribe();
  });

  it('같은 앱 버전이면 저장한 조회를 Instant 문자열 그대로 복원한다', async () => {
    // Given
    const buster = createQueryCacheBuster({ appVersion: '1.14.0', language: 'ko' });

    // When
    const restored = await saveAndRestore(buster, buster);

    // Then
    expect(restored).toEqual({ savedAt: '2026-11-02T00:00:00.000Z' });
  });

  it('옛 캐시 스키마 버전(6)이 기간 키로 저장한 완료 기록 캐시는 복원하지 않고 다시 조회하게 둔다', async () => {
    // Given
    const legacyBuster = '6:1.14.0:ko';
    const currentBuster = createQueryCacheBuster({ appVersion: '1.14.0', language: 'ko' });

    // When
    const restored = await saveAndRestore(legacyBuster, currentBuster);

    // Then
    expect(currentBuster.startsWith('9:')).toBe(true);
    expect(restored).toBeUndefined();
  });

  it('실제 저장·복원을 거친 달력 요약과 목록에도 체크 결과를 날짜 순서대로 반영한다', async () => {
    // Given
    jest.setSystemTime(new Date(2026, 10, 5, 12));
    const date = createDateKey('2026-11-05');
    const listKey = TODO_QUERY_KEYS.listByDate({ date });
    const rangeKey = TODO_QUERY_KEYS.completionsByMonth({ month: '2026-11-01' });
    const storage = createQueryCacheStorage(createMemorySyncStorage());
    storage.setOwner('user-1');
    const options = createQueryPersistOptions({
      storage,
      buster: '3:1.15.0:ko',
      schemas: PERSISTED_QUERY_SCHEMAS,
    });
    const source = createClient();
    source.getQueryCache().build(source, { queryKey: listKey, ...PERSISTED_QUERY_OPTIONS });
    source.getQueryCache().build(source, { queryKey: rangeKey, ...PERSISTED_QUERY_OPTIONS });
    source.setQueryData<TodoListResult>(listKey, {
      todos: [createParentTodo({ startDate: date, completed: true })],
      hasNext: false,
      nextCursor: null,
    });
    source.setQueryData<DailyCompletionsResult>(rangeKey, {
      completions: [
        {
          date: createDateKey('2026-11-07'),
          totalTodos: 1,
          completedTodos: 0,
          isComplete: false,
          completionRate: 0,
          categoryBreakdown: [
            { categoryId: 1, color: '#FF0000', totalTodos: 1, completedTodos: 0 },
          ],
        },
      ],
      totalCompleteDays: 0,
      dateRange: { startDate: createDateKey('2026-11-01'), endDate: createDateKey('2026-11-07') },
    });
    await persistQueryClientSave({ queryClient: source, ...options });
    options.flush();
    const restored = createClient();
    await persistQueryClientRestore({ queryClient: restored, ...options });

    // When
    syncDailyCompletionWithList(restored, { date });

    // Then
    const synced = restored.getQueryData<DailyCompletionsResult>(rangeKey);
    expect(synced?.completions.map((completion) => completion.date)).toEqual([date, '2026-11-07']);
    expect(synced?.totalCompleteDays).toBe(1);
  });

  it('앱 버전이 바뀌면 이전 캐시를 복원하지 않는다', async () => {
    // When
    const restored = await saveAndRestore(
      createQueryCacheBuster({ appVersion: '1.14.0', language: 'ko' }),
      createQueryCacheBuster({ appVersion: '1.15.0', language: 'ko' }),
    );

    // Then
    expect(restored).toBeUndefined();
  });

  it('표시 언어가 바뀌면 이전 언어로 받은 캐시를 복원하지 않는다', async () => {
    // When
    const restored = await saveAndRestore(
      createQueryCacheBuster({ appVersion: '1.14.0', language: 'ko' }),
      createQueryCacheBuster({ appVersion: '1.14.0', language: 'en' }),
    );

    // Then
    expect(restored).toBeUndefined();
  });
});
