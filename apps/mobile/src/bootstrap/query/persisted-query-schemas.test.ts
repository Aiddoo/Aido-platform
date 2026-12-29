import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createEntitlementSnapshot } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { ENTITLEMENT_QUERY_KEYS } from '@src/features/billing/subscription/queries/entitlement-query-keys';
import { createPreference } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { PREFERENCE_QUERY_KEYS } from '@src/features/identity/preference/queries/preference-query-keys';
import { createCurrentUserDto } from '@src/features/identity/user/__tests__/user.fixtures';
import { toUser } from '@src/features/identity/user/apis/user.mapper';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { createTodoCategoryWithCountDto } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import { toTodoCategoryWithCount } from '@src/features/planning/category/apis/todo-category.mapper';
import { TODO_CATEGORY_QUERY_KEYS } from '@src/features/planning/category/queries/todo-category-query-keys';
import { createParentTodo } from '@src/features/planning/todo/__tests__/sub-todo.fixtures';
import { createDailyCompletionsDto } from '@src/features/planning/todo/__tests__/todo.fixtures';
import { toDailyCompletionsResult } from '@src/features/planning/todo/apis/todo.mapper';
import { TODO_QUERY_KEYS } from '@src/features/planning/todo/queries/todo-query-keys';
import {
  createFriendsListDto,
  createFriendUser,
} from '@src/features/social/friend/__tests__/friend.fixtures';
import { toFriendsPage } from '@src/features/social/friend/apis/friend.mapper';
import { FRIEND_QUERY_KEYS } from '@src/features/social/friend/queries/friend-query-keys';
import { createWeatherReport } from '@src/features/weather/__tests__/weather-report.fixtures';
import { WEATHER_QUERY_KEYS } from '@src/features/weather/queries/weather-query-keys';
import { PERSISTED_QUERY_OPTIONS } from '@src/shared/constants/query-persistence';
import { setGlobalLogger } from '@src/shared/infra/logger/global-logger';
import {
  createAppLoggerStub,
  createMemorySyncStorage,
  createTestQueryClient,
} from '@src/testing/core';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { dehydrate, partialMatchKey, type QueryKey } from '@tanstack/react-query';
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from '@tanstack/react-query-persist-client';
import { isEqual, uniq } from 'es-toolkit';

import { PERSISTED_QUERY_SCHEMAS } from './persisted-query-schemas';
import { QUERY_CACHE_LOG_EVENT } from './query-cache-log-events';
import {
  createQueryCacheBuster,
  createQueryCacheStorage,
  createQueryPersistOptions,
  QUERY_CACHE_STORAGE_KEY,
} from './query-cache-persistence';

const SNAPSHOT_KEY = QUERY_CACHE_STORAGE_KEY + ':user-1';
const ME_KEY = USER_QUERY_KEYS.me();
const LIST_KEY = TODO_QUERY_KEYS.listByDate({ date: '2026-11-07' });
const REPORT_KEY = WEATHER_QUERY_KEYS.report({ locationRevision: 1 });

type CacheEntry = [QueryKey, unknown];

function createValidCache(): CacheEntry[] {
  return [
    [ME_KEY, toUser(createCurrentUserDto())],
    [LIST_KEY, { todos: [createParentTodo()], hasNext: false, nextCursor: null }],
    [
      TODO_CATEGORY_QUERY_KEYS.list(),
      { categories: [toTodoCategoryWithCount(createTodoCategoryWithCountDto())] },
    ],
    [
      TODO_QUERY_KEYS.completionsByMonth({ month: '2026-11-01' }),
      toDailyCompletionsResult(createDailyCompletionsDto()),
    ],
    [ENTITLEMENT_QUERY_KEYS.snapshot(), createEntitlementSnapshot()],
    [PREFERENCE_QUERY_KEYS.current(), createPreference()],
    [
      FRIEND_QUERY_KEYS.friends(),
      {
        pages: [toFriendsPage(createFriendsListDto())],
        pageParams: ['follow-0'],
      },
    ],
    [
      WEATHER_QUERY_KEYS.location(),
      {
        status: 'located',
        registered: { latitude: 37.5, longitude: 127, timezone: 'Asia/Seoul' },
        place: null,
        countryCode: 'KR',
        revision: 1,
        isLastKnown: false,
      },
    ],
    [REPORT_KEY, createWeatherReport()],
  ];
}

function replaceData(cache: CacheEntry[], target: QueryKey, data: unknown): CacheEntry[] {
  return cache.map(([queryKey, current]) => [queryKey, isEqual(queryKey, target) ? data : current]);
}

function createSourceClient(cache: CacheEntry[]) {
  const source = createTestQueryClient();
  for (const [queryKey, data] of cache) {
    source.getQueryCache().build(source, { queryKey, ...PERSISTED_QUERY_OPTIONS });
    source.setQueryData(queryKey, data);
  }
  return source;
}

function createPersistence() {
  const backing = createMemorySyncStorage();
  const storage = createQueryCacheStorage(backing);
  storage.setOwner('user-1');
  const options = createQueryPersistOptions({
    storage,
    buster: createQueryCacheBuster({ appVersion: '2.0.1', language: 'ko' }),
    schemas: PERSISTED_QUERY_SCHEMAS,
  });
  return { backing, storage, options };
}

async function saveThenRestore(cache: CacheEntry[]) {
  const { backing, storage, options } = createPersistence();
  const source = createSourceClient(cache);
  await persistQueryClientSave({ queryClient: source, ...options });
  options.flush();

  const restored = createTestQueryClient();
  await persistQueryClientRestore({ queryClient: restored, ...options });
  return { source, restored, backing, storage, options };
}

function createFriendPages() {
  const first = createFriendUser('first');
  const second = createFriendUser('second');
  return {
    pages: [
      { items: [first], nextCursor: first.followId, totalCount: 2 },
      { items: [second], nextCursor: null, totalCount: 2 },
    ],
    pageParams: [undefined, first.followId],
  };
}

function createLegacySnapshot(cache: CacheEntry[]) {
  const { backing, options } = createPersistence();
  backing.set(
    SNAPSHOT_KEY,
    JSON.stringify({
      buster: '9:2.0.1:ko',
      timestamp: Date.now(),
      clientState: dehydrate(createSourceClient(cache)),
    }),
  );
  return options;
}

describe('영속 캐시 복원 검증', () => {
  setupFakeTimersPerTest({ now: new Date(2026, 10, 7, 12) });

  const logger = createAppLoggerStub();

  beforeEach(() => {
    setGlobalLogger(logger);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('앱이 저장하는 조회는 모두 값 그대로 복원되고 로그를 남기지 않는다', async () => {
    // Given
    const cache = createValidCache();

    // When
    const { restored } = await saveThenRestore(cache);

    // Then
    for (const [queryKey, data] of cache) {
      expect(restored.getQueryData(queryKey)).toEqual(data);
    }
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('저장을 기다리다 해가 바뀌면 쓰는 날 기준 앞뒤 하루와 앞뒤 한 달만 남긴다', async () => {
    // Given
    jest.setSystemTime(new Date(2026, 11, 31, 23, 59, 59));
    const { storage, options } = createPersistence();
    const days = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];
    const months = ['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01'];
    const listKeys = days.map((date) => TODO_QUERY_KEYS.listByDate({ date }));
    const monthKeys = months.map((month) => TODO_QUERY_KEYS.completionsByMonth({ month }));
    const monthData = toDailyCompletionsResult(createDailyCompletionsDto());
    const source = createSourceClient([
      ...listKeys.map<CacheEntry>((key) => [key, { todos: [], hasNext: false, nextCursor: null }]),
      ...monthKeys.map<CacheEntry>((key) => [key, monthData]),
    ]);
    await persistQueryClientSave({ queryClient: source, ...options });

    // When
    jest.setSystemTime(new Date(2027, 0, 1, 0, 0, 1));
    options.flush();

    // Then
    const snapshot = storage.readSnapshot();
    const isSaved = (key: QueryKey) => snapshot?.includes(JSON.stringify(key));
    expect(listKeys.map(isSaved)).toEqual([false, true, true, true, false]);
    expect(monthKeys.map(isSaved)).toEqual([false, true, true, true, false]);
    expect(source.getQueryCache().getAll()).toHaveLength(10);
  });

  it('저장본이 하루 안이어도 자정을 지나 만료된 날짜와 달은 복원하지 않는다', async () => {
    // Given
    jest.setSystemTime(new Date(2026, 11, 31, 23, 59));
    const oldList = TODO_QUERY_KEYS.listByDate({ date: '2026-12-30' });
    const oldMonth = TODO_QUERY_KEYS.completionsByMonth({ month: '2026-11-01' });
    const yesterday = TODO_QUERY_KEYS.listByDate({ date: '2026-12-31' });
    const lastMonth = TODO_QUERY_KEYS.completionsByMonth({ month: '2026-12-01' });
    const list = { todos: [createParentTodo()], hasNext: false, nextCursor: null };
    const month = toDailyCompletionsResult(createDailyCompletionsDto());
    const options = createLegacySnapshot([
      [oldList, list],
      [oldMonth, month],
      [yesterday, list],
      [lastMonth, month],
    ]);
    const restored = createTestQueryClient();

    // When
    jest.setSystemTime(new Date(2027, 0, 1, 0, 1));
    await persistQueryClientRestore({ queryClient: restored, ...options });

    // Then
    expect(restored.getQueryData(oldList)).toBeUndefined();
    expect(restored.getQueryData(oldMonth)).toBeUndefined();
    expect(restored.getQueryData(yesterday)).toEqual(list);
    expect(restored.getQueryData(lastMonth)).toEqual(month);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('친구는 첫 쪽과 그 커서만 저장하고 실행 중인 목록의 두 쪽은 그대로 둔다', async () => {
    // Given
    const key = FRIEND_QUERY_KEYS.friends();
    const data = createFriendPages();

    // When
    const { source, storage, restored } = await saveThenRestore([[key, data]]);

    // Then
    expect(source.getQueryData(key)).toBe(data);
    expect(data).toEqual(createFriendPages());
    expect(storage.readSnapshot()).not.toContain('follow-second');
    expect(storage.readSnapshot()).toContain('"pageParams":[null]');
    expect(restored.getQueryData(key)).toEqual({ pages: [data.pages[0]], pageParams: [null] });
  });

  it('여러 쪽을 남긴 옛 저장본에서 뒤쪽이 깨져도 첫 쪽과 다음 커서를 복원한다', async () => {
    // Given
    const key = FRIEND_QUERY_KEYS.friends();
    const { pages, pageParams } = createFriendPages();
    const options = createLegacySnapshot([[key, { pages: [pages[0], null], pageParams }]]);
    const restored = createTestQueryClient();

    // When
    await persistQueryClientRestore({ queryClient: restored, ...options });

    // Then
    expect(restored.getQueryData(key)).toEqual({ pages: [pages[0]], pageParams: [null] });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it.each([
    { name: '첫 쪽이 없는', data: { pages: [], pageParams: [] } },
    { name: '첫 쪽이 깨진', data: { pages: [null], pageParams: [null] } },
    { name: '커서가 빠진', data: { pages: createFriendPages().pages, pageParams: [null] } },
    { name: '첫 커서가 숫자인', data: { pages: createFriendPages().pages, pageParams: [1, 'a'] } },
  ])('$name 친구 목록은 버리고 내 정보는 복원한다', async ({ data }) => {
    // Given
    const key = FRIEND_QUERY_KEYS.friends();
    const options = createLegacySnapshot(replaceData(createValidCache(), key, data));
    const restored = createTestQueryClient();

    // When
    await persistQueryClientRestore({ queryClient: restored, ...options });

    // Then
    expect(restored.getQueryData(key)).toBeUndefined();
    expect(restored.getQueryData(ME_KEY)).toBeDefined();
  });

  it('깨진 값 하나는 그 조회만 버리고 나머지는 복원한다', async () => {
    // Given
    const cache = replaceData(createValidCache(), ME_KEY, { id: 'user-1', premiumAccess: null });

    // When
    const { restored } = await saveThenRestore(cache);

    // Then
    expect(restored.getQueryData(ME_KEY)).toBeUndefined();
    expect(restored.getQueryData(LIST_KEY)).toBeDefined();
    expect(restored.getQueryData(REPORT_KEY)).toBeDefined();
  });

  it('모양이 옛날인 값은 버린다', async () => {
    // Given
    const oldShape = { todos: [{ title: createParentTodo().title }], total: 1 };
    const cache = replaceData(createValidCache(), LIST_KEY, oldShape);

    // When
    const { restored } = await saveThenRestore(cache);

    // Then
    expect(restored.getQueryData(LIST_KEY)).toBeUndefined();
    expect(restored.getQueryData(ME_KEY)).toBeDefined();
  });

  it('한 항목만 깨진 목록은 목록 조회 전체를 버린다', async () => {
    // Given
    const broken = { ...createParentTodo(), scheduledAt: '어제' };
    const cache = replaceData(createValidCache(), LIST_KEY, {
      todos: [createParentTodo(), broken],
      hasNext: false,
      nextCursor: null,
    });

    // When
    const { restored } = await saveThenRestore(cache);

    // Then
    expect(restored.getQueryData(LIST_KEY)).toBeUndefined();
    expect(restored.getQueryData(TODO_CATEGORY_QUERY_KEYS.list())).toBeDefined();
  });

  it('날짜 칸이 깨진 날씨 리포트는 버린다', async () => {
    // Given
    const cache = replaceData(createValidCache(), REPORT_KEY, {
      ...createWeatherReport(),
      fetchedAt: '어제',
    });

    // When
    const { restored } = await saveThenRestore(cache);

    // Then
    expect(restored.getQueryData(REPORT_KEY)).toBeUndefined();
  });

  it('값이 null이거나 문자열이어도 앱이 죽지 않고 그 조회만 버린다', async () => {
    // Given
    const cache = replaceData(
      replaceData(createValidCache(), FRIEND_QUERY_KEYS.friends(), null),
      ENTITLEMENT_QUERY_KEYS.snapshot(),
      '깨짐',
    );

    // When
    const { restored } = await saveThenRestore(cache);

    // Then
    expect(restored.getQueryData(FRIEND_QUERY_KEYS.friends())).toBeUndefined();
    expect(restored.getQueryData(ENTITLEMENT_QUERY_KEYS.snapshot())).toBeUndefined();
    expect(restored.getQueryData(ME_KEY)).toBeDefined();
  });

  it('표에 없는 조회는 검증할 수 없어 버린다', async () => {
    // Given
    const cache: CacheEntry[] = [[['unknown-query'], { any: 'value' }]];

    // When
    const { restored } = await saveThenRestore(cache);

    // Then
    expect(restored.getQueryData(['unknown-query'])).toBeUndefined();
  });

  it('버린 조회는 개수와 키 뿌리만 로그로 남기고 사용자 데이터는 넣지 않는다', async () => {
    // Given
    const cache = replaceData(createValidCache(), ME_KEY, {
      ...toUser(createCurrentUserDto()),
      email: 12_345,
    });

    // When
    await saveThenRestore(cache);

    // Then
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(QUERY_CACHE_LOG_EVENT.RESTORED_QUERIES_DROPPED, {
      droppedCount: 1,
      totalCount: 9,
      droppedRoots: 'user',
    });
  });

  it('키가 다르거나 형식이 틀린 조회와 중단한 변경 요청은 버리고 정상 조회만 복원한다', async () => {
    // Given
    const backing = createMemorySyncStorage();
    const storage = createQueryCacheStorage(backing);
    storage.setOwner('user-1');
    const options = createQueryPersistOptions({
      storage,
      buster: 'b',
      schemas: PERSISTED_QUERY_SCHEMAS,
    });
    const state = dehydrate(createSourceClient(createValidCache()));
    const queries = state.queries.map((query) =>
      isEqual(query.queryKey, ME_KEY) ? { ...query, queryHash: 'other-user' } : query,
    );
    backing.set(
      SNAPSHOT_KEY,
      JSON.stringify({
        buster: 'b',
        timestamp: Date.now(),
        clientState: {
          queries: [...queries, null, { queryKey: ['invalid'] }],
          mutations: [{ mutationKey: ['oldWrite'], state: { status: 'pending', isPaused: true } }],
        },
      }),
    );
    const restored = createTestQueryClient();

    // When
    await persistQueryClientRestore({ queryClient: restored, ...options });

    // Then
    expect(restored.getQueryData(ME_KEY)).toBeUndefined();
    expect(restored.getQueryData(LIST_KEY)).toBeDefined();
    expect(restored.getMutationCache().getAll()).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(QUERY_CACHE_LOG_EVENT.RESTORED_QUERIES_DROPPED, {
      droppedCount: 3,
      totalCount: 11,
      droppedRoots: 'unknown',
    });
  });

  it('이름만 같은 키와 유효하지 않은 날짜는 조회 모델이 맞아도 버린다', async () => {
    // Given
    const invalidUserKey = [...ME_KEY, 'user-2'];
    const invalidDateKey = TODO_QUERY_KEYS.listByDate({ date: '2026-02-30' });
    const cache: CacheEntry[] = [
      [invalidUserKey, toUser(createCurrentUserDto())],
      [invalidDateKey, { todos: [createParentTodo()], hasNext: false, nextCursor: null }],
    ];

    // When
    const { restored } = await saveThenRestore(cache);

    // Then
    expect(restored.getQueryData(invalidUserKey)).toBeUndefined();
    expect(restored.getQueryData(invalidDateKey)).toBeUndefined();
  });

  it.each(['{깨진 JSON', 'null', '{"clientState":{"queries":42}}'])(
    '복원할 수 없는 저장값 %s은 지우고 계속한다',
    async (raw) => {
      // Given
      const { storage, backing, options } = await saveThenRestore(createValidCache());
      backing.set(SNAPSHOT_KEY, raw);
      const restored = createTestQueryClient();

      // When
      await persistQueryClientRestore({ queryClient: restored, ...options });

      // Then
      expect(restored.getQueryData(ME_KEY)).toBeUndefined();
      expect(storage.readSnapshot()).toBeNull();
    },
  );
});

describe('PERSISTED_QUERY_SCHEMAS', () => {
  const PERSISTED_QUERY_KEY_SAMPLES: Record<string, QueryKey> = {
    'USER_QUERY_KEYS.me': ME_KEY,
    'PREFERENCE_QUERY_KEYS.current': PREFERENCE_QUERY_KEYS.current(),
    'TODO_CATEGORY_QUERY_KEYS.list': TODO_CATEGORY_QUERY_KEYS.list(),
    'TODO_QUERY_KEYS.listByDate': LIST_KEY,
    'TODO_QUERY_KEYS.completionsByMonth': TODO_QUERY_KEYS.completionsByMonth({
      month: '2026-11-01',
    }),
    'FRIEND_QUERY_KEYS.friends': FRIEND_QUERY_KEYS.friends(),
    'WEATHER_QUERY_KEYS.location': WEATHER_QUERY_KEYS.location(),
    'WEATHER_QUERY_KEYS.report': REPORT_KEY,
    'ENTITLEMENT_QUERY_KEYS.snapshot': ENTITLEMENT_QUERY_KEYS.snapshot(),
  };

  function listSourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      return entry.isDirectory() ? listSourceFiles(path) : [path];
    });
  }

  function findPersistedQueryKeyNames(): string[] {
    const queryFiles = listSourceFiles(join(__dirname, '../../features')).filter(
      (path) => path.endsWith('.queries.ts') && !path.includes('__tests__'),
    );
    const names = queryFiles.flatMap((path) =>
      readFileSync(path, 'utf8')
        // 쿼리 옵션을 내보내지 않는 지역 함수(달력 범위 조회 등)에 둘 수도 있어 모든 함수 선언을 훑는다
        .split(/^(?:export )?function /m)
        .slice(1)
        .filter((block) => block.includes('PERSISTED_QUERY_OPTIONS'))
        .map((block) => /queryKey: (\w+_QUERY_KEYS\.\w+)\(/.exec(block)?.[1] ?? 'UNKNOWN'),
    );
    return uniq(names);
  }

  it('meta.persist가 달린 쿼리 키가 모두 표에 있다', () => {
    // Given
    const persistedKeyNames = findPersistedQueryKeyNames();

    // When
    const missing = persistedKeyNames.filter((name) => {
      const sample = PERSISTED_QUERY_KEY_SAMPLES[name];
      return (
        sample == null ||
        !PERSISTED_QUERY_SCHEMAS.some(({ queryKey }) => partialMatchKey(sample, queryKey))
      );
    });

    // Then
    expect(missing).toEqual([]);
    expect([...persistedKeyNames].sort()).toEqual(Object.keys(PERSISTED_QUERY_KEY_SAMPLES).sort());
  });
});
