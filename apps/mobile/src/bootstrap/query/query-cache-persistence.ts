import type { EnumerableSyncStorage } from '@src/core/ports/sync-storage';
import {
  shouldPersistCompletionMonth,
  shouldPersistTodosByDate,
} from '@src/features/planning/todo/queries/todo-cache';
import { TODO_QUERY_KEYS } from '@src/features/planning/todo/queries/todo-query-keys';
import { FRIEND_QUERY_KEYS } from '@src/features/social/friend/queries/friend-query-keys';
import { firstFriendPage } from '@src/features/social/friend/schemas/friend-list-storage.schema';
import { appQueryMetaSchema } from '@src/shared/constants/query-meta';
import { QUERY_CACHE_MAX_AGE_MS } from '@src/shared/constants/query-persistence';
import { SECOND_MS } from '@src/shared/constants/time-units';
import { readLocalDateState } from '@src/shared/date/clock';
import { type DateKey, getDayOfMonth, isDateKey } from '@src/shared/date/date-key';
import { logger } from '@src/shared/infra/logger/global-logger';
import { parseStoredJson } from '@src/shared/utils/parse-stored-json';
import {
  defaultShouldDehydrateQuery,
  hashKey,
  partialMatchKey,
  type Query,
  type QueryKey,
} from '@tanstack/react-query';
import type {
  PersistedClient,
  PersistQueryClientOptions,
} from '@tanstack/react-query-persist-client';
import { isEqual, noop, throttle, uniq } from 'es-toolkit';
import { isMatching, P } from 'ts-pattern';
import { z } from 'zod';

import { QUERY_CACHE_LOG_EVENT } from './query-cache-log-events';

// ⚠️ 영속 계약: 이미 저장된 캐시를 가리키므로 이름을 바꾸면 기존 캐시를 한 번 잃는다
export const QUERY_CACHE_STORAGE_KEY = 'aido.query-cache';
const QUERY_CACHE_OWNER_KEY = 'aido.query-cache.owner';

/** 영속 쿼리의 키나 클라이언트 모델의 모양이 바뀌면 올려 이전 캐시를 버린다 */
const QUERY_CACHE_SCHEMA_VERSION = 9;

const QUERY_CACHE_PERSIST_THROTTLE_MS = 5 * SECOND_MS;

/** persister가 쓰는 저장소. 캐시는 주인(사용자 id)별 키에 두고, 주인이 없으면 읽지도 쓰지도 않는다 */
export interface QueryCacheStorage {
  readSnapshot(): string | null;
  scheduleSave(client: PersistedClient): void;
  flush(): void;
  cancel(): void;
  removeClient(): void;
  /** 로그인한 사용자를 캐시 주인으로 정한다. 주인이 바뀌면 이전 주인의 캐시를 지운다 */
  setOwner(userId: string): void;
  /** 캐시와 주인을 모두 지운다. 로그아웃·세션 만료 때 부른다 */
  clear(): void;
}

/** 조회 캐시만 담는 인스턴스. 통째로 비워도 다른 값이 지워지지 않는다 */
type QueryCacheInstance = Pick<EnumerableSyncStorage, 'get' | 'set' | 'remove' | 'clear'>;

/** 암호화 저장소를 열지 못했을 때. 캐시를 기기에 남기지 않고 주인 지정·삭제도 할 일이 없다 */
export const disabledQueryCacheStorage: QueryCacheStorage = {
  readSnapshot: () => null,
  scheduleSave: noop,
  flush: noop,
  cancel: noop,
  removeClient: noop,
  setOwner: noop,
  clear: noop,
};

const TODO_LISTS = TODO_QUERY_KEYS.lists();
const COMPLETION_MONTHS = TODO_QUERY_KEYS.completionMonths();
const FRIENDS_HASH = hashKey(FRIEND_QUERY_KEYS.friends());

// maxAge는 저장본 전체의 나이다. 지난 실행에서 받은 persist 표시만 보면 옛 날짜도 매번 수명이 늘어난다.
function isInPersistenceWindow(key: QueryKey, todayKey: DateKey): boolean {
  const params = key.at(-1);
  if (partialMatchKey(key, TODO_LISTS)) {
    return (
      isMatching({ date: P.string }, params) &&
      isDateKey(params.date) &&
      shouldPersistTodosByDate({ date: params.date, todayKey })
    );
  }
  if (partialMatchKey(key, COMPLETION_MONTHS)) {
    return (
      isMatching({ month: P.string }, params) &&
      isDateKey(params.month) &&
      getDayOfMonth(params.month) === 1 &&
      shouldPersistCompletionMonth({ month: params.month, todayKey })
    );
  }
  return true;
}

type PersistedQuery = PersistedClient['clientState']['queries'][number];

// 실제 쓰기 직전에 한 번만 고른다. 비교용 값에도 버린 친구 페이지를 남기지 않는다.
function prepareSnapshot(client: PersistedClient) {
  const { currentLocalDateKey } = readLocalDateState();
  const queries: PersistedQuery[] = [];
  const comparable: Pick<PersistedQuery, 'queryHash' | 'queryType' | 'meta' | 'state'>[] = [];

  for (const query of client.clientState.queries) {
    if (!isInPersistenceWindow(query.queryKey, currentLocalDateKey)) {
      continue;
    }
    const { queryHash, queryType, meta, state } = query;
    const isFriends = queryHash === FRIENDS_HASH;
    const data = isFriends ? firstFriendPage(state.data) : state.data;
    if (isFriends && data == null) {
      continue;
    }
    const retained = data === state.data ? query : { ...query, state: { ...state, data } };
    queries.push(retained);
    // timestamp와 dehydratedAt은 TanStack이 저장을 요청할 때마다 바뀐다.
    comparable.push({ queryHash, queryType, meta, state: retained.state });
  }

  return {
    snapshot: { ...client, clientState: { ...client.clientState, queries } },
    comparable: { buster: client.buster, queries: comparable },
  };
}

export function createQueryCacheStorage(storage: QueryCacheInstance): QueryCacheStorage {
  let lastSaved: ReturnType<typeof prepareSnapshot>['comparable'] | null = null;
  const ownedKey = () => {
    const ownerId = storage.get(QUERY_CACHE_OWNER_KEY);
    return ownerId == null ? null : `${QUERY_CACHE_STORAGE_KEY}:${encodeURIComponent(ownerId)}`;
  };

  // 직렬화와 동기 쓰기를 한 번에 끝내야 그 사이에 캐시 주인이 바뀌지 않는다.
  const scheduleSave = throttle(
    (client: PersistedClient) => {
      try {
        const key = ownedKey();
        if (key == null) {
          return;
        }
        const { snapshot, comparable } = prepareSnapshot(client);
        if (isEqual(lastSaved, comparable)) {
          return;
        }
        storage.set(key, JSON.stringify(snapshot));
        lastSaved = comparable;
      } catch {
        // 기기 저장에 실패해도 메모리 캐시는 유효하고 다음 조회 때 다시 쓴다.
      }
    },
    QUERY_CACHE_PERSIST_THROTTLE_MS,
    { edges: ['trailing'] },
  );

  const cancel = () => {
    scheduleSave.cancel();
    lastSaved = null;
  };

  const clear = () => {
    cancel();
    storage.clear();
  };

  return {
    readSnapshot: () => {
      const owned = ownedKey();
      return owned == null ? null : (storage.get(owned) ?? null);
    },
    scheduleSave,
    flush: () => {
      scheduleSave.flush();
      scheduleSave.cancel();
    },
    cancel,
    removeClient: () => {
      cancel();
      const owned = ownedKey();
      if (owned != null) {
        storage.remove(owned);
      }
    },
    setOwner: (userId) => {
      if (storage.get(QUERY_CACHE_OWNER_KEY) === userId) {
        return;
      }
      // 키 하나만 지우면 이전 주인의 다른 키가 파일에 남는다
      clear();
      storage.set(QUERY_CACHE_OWNER_KEY, userId);
    },
    clear,
  };
}

/** 암호화 이전에 기본 MMKV에 평문으로 남긴 캐시와 주인을 지운다. 1.15.x 이하 설치가 0이 된 뒤 지운다(compatibility.md) */
export function removePlaintextQueryCache(
  storage: Pick<EnumerableSyncStorage, 'keys' | 'remove'>,
): void {
  for (const key of storage.keys()) {
    if (
      key === QUERY_CACHE_STORAGE_KEY ||
      key === QUERY_CACHE_OWNER_KEY ||
      key.startsWith(`${QUERY_CACHE_STORAGE_KEY}:`)
    ) {
      storage.remove(key);
    }
  }
}

/** 성공한 조회 중 opt-in한 것만 저장한다. 실패·대기 중인 조회와 opt-in하지 않은 조회는 남기지 않는다 */
export function shouldPersistQuery(query: Query): boolean {
  return defaultShouldDehydrateQuery(query) && query.meta?.persist === true;
}

export interface PersistedQuerySchema {
  queryKey: QueryKey;
  /** 날짜·위치처럼 키 마지막에 인자 객체가 붙는 조회만 지정한다. */
  params?: z.ZodType;
  schema: z.ZodType;
}

const persistedClientSchema = z.object({
  buster: z.string(),
  timestamp: z.int().nonnegative(),
  clientState: z.object({ queries: z.array(z.unknown()) }),
});

const persistedQuerySchema = z.object({
  queryKey: z.array(z.unknown()),
  queryHash: z.string(),
  queryType: z.literal('infinite').optional(),
  dehydratedAt: z.int().nonnegative(),
  meta: appQueryMetaSchema.extend({ persist: z.literal(true) }),
  state: z.object({
    data: z.unknown(),
    status: z.literal('success'),
    dataUpdatedAt: z.int().nonnegative(),
    dataUpdateCount: z.int().nonnegative(),
    errorUpdatedAt: z.int().nonnegative(),
    errorUpdateCount: z.int().nonnegative(),
    isInvalidated: z.boolean(),
  }),
});

function matchesQueryKey(key: QueryKey, { queryKey, params }: PersistedQuerySchema): boolean {
  if (!partialMatchKey(key, queryKey)) {
    return false;
  }
  if (params == null) {
    return key.length === queryKey.length;
  }
  return key.length === queryKey.length + 1 && params.safeParse(key.at(-1)).success;
}

function restoreQueries(
  client: z.infer<typeof persistedClientSchema>,
  schemas: readonly PersistedQuerySchema[],
): PersistedClient {
  const { currentLocalDateKey } = readLocalDateState();
  const queries: PersistedQuery[] = [];
  const droppedRoots: string[] = [];

  for (const stored of client.clientState.queries) {
    const parsed = persistedQuerySchema.safeParse(stored);
    if (!parsed.success) {
      droppedRoots.push('unknown');
      continue;
    }
    const query = parsed.data;
    const entry = schemas.find((schema) => matchesQueryKey(query.queryKey, schema));
    if (entry == null || query.queryHash !== hashKey(query.queryKey)) {
      droppedRoots.push('unknown');
      continue;
    }
    if (!isInPersistenceWindow(query.queryKey, currentLocalDateKey)) {
      continue;
    }
    const model = entry.schema.safeParse(query.state.data);
    if (!model.success || model.data == null) {
      droppedRoots.push(String(entry.queryKey[0]));
      continue;
    }

    // 이전 프로세스의 재시도·통신 상태와 변경 요청은 이어받지 않는다.
    queries.push({
      ...query,
      state: {
        ...query.state,
        data: model.data,
        error: null,
        fetchStatus: 'idle',
        fetchMeta: null,
        fetchFailureCount: 0,
        fetchFailureReason: null,
      },
    });
  }

  if (droppedRoots.length > 0) {
    logger.warn(QUERY_CACHE_LOG_EVENT.RESTORED_QUERIES_DROPPED, {
      droppedCount: droppedRoots.length,
      totalCount: client.clientState.queries.length,
      droppedRoots: uniq(droppedRoots).join(','),
    });
  }
  return { ...client, clientState: { queries, mutations: [] } };
}

/** 앱 버전이 바뀌면 모델 모양이 달라질 수 있고, 서버가 표시 언어로 만든 값(날씨·알림·AI 결과)이 있어 다른 언어의 캐시도 복원하지 않는다 */
export function createQueryCacheBuster({
  appVersion,
  language,
}: {
  appVersion: string;
  language: string;
}): string {
  return `${QUERY_CACHE_SCHEMA_VERSION}:${appVersion}:${language}`;
}

interface QueryPersistOptions extends Omit<PersistQueryClientOptions, 'queryClient'> {
  /** 미뤄 둔 저장을 바로 쓴다. 앱이 뒤로 갈 때 부른다 */
  flush: () => void;
  cancel: () => void;
}

export function createQueryPersistOptions({
  storage,
  buster,
  schemas,
}: {
  storage: QueryCacheStorage;
  buster: string;
  schemas: readonly PersistedQuerySchema[];
}): QueryPersistOptions {
  return {
    persister: {
      persistClient: storage.scheduleSave,
      restoreClient: () => {
        const text = storage.readSnapshot();
        if (text == null) {
          return undefined;
        }
        const client = parseStoredJson(text, persistedClientSchema);
        if (client == null) {
          storage.removeClient();
          return undefined;
        }
        return restoreQueries(client, schemas);
      },
      removeClient: storage.removeClient,
    },
    flush: storage.flush,
    cancel: storage.cancel,
    maxAge: QUERY_CACHE_MAX_AGE_MS,
    buster,
    dehydrateOptions: {
      shouldDehydrateQuery: shouldPersistQuery,
      shouldDehydrateMutation: () => false,
    },
    // 복원 뒤 아직 화면이 구독하지 않은 조회도 maxAge 동안 남긴다
    hydrateOptions: { defaultOptions: { queries: { gcTime: QUERY_CACHE_MAX_AGE_MS } } },
  };
}
