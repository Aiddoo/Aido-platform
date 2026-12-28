import {
  createQueryCacheStorage,
  type QueryCacheStorage,
} from '@src/bootstrap/query/query-cache-persistence';
import { ok } from '@src/core/errors/result';
import { createAuthSessionStoreStub } from '@src/features/identity/auth/__tests__/create-auth-session-store-stub';
import {
  createCurrentUserDto,
  createUser,
} from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { createSpokenDraft } from '@src/features/voice/__tests__/voice.fixtures';
import { HOUR_MS } from '@src/shared/constants/time-units';
import { getNowInstant } from '@src/shared/date/clock';
import { createDraftKey } from '@src/shared/draft/draft.model';
import { KeychainLockedError } from '@src/shared/errors';
import { openEncryptedStorage } from '@src/shared/infra/storage/encrypted-draft-storage';
import {
  createHttpClientStub,
  createLocalFileSystemFake,
  createMemoryKeyValueStorage,
  createMemorySyncStorage,
  createPendingResponse,
  createTestDi,
  createTestQueryClient,
  type TestDi,
  seedQueryCacheStorage,
} from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { waitFor } from '@testing-library/react-native';
import { z } from 'zod';

import { useClaimDeviceDataForUser } from './use-claim-device-data-for-user';

const CURRENT_USER_ID = createCurrentUserDto().userId;

const createMemoDraftKey = (ownerId: string) =>
  createDraftKey({
    ownerId,
    scope: 'memo',
    target: ['create'],
    schema: z.object({ content: z.string() }),
  });

describe('useClaimDeviceDataForUser', () => {
  let di: TestDi;
  let queryCacheStorage: QueryCacheStorage;

  beforeEach(() => {
    queryCacheStorage = createQueryCacheStorage(createMemorySyncStorage());
    const httpClient = createHttpClientStub();
    httpClient.get.mockResolvedValue(ok(createCurrentUserDto()));
    di = createTestDi({
      ports: { httpClient, queryCacheStorage },
      seeds: { authSessionStore: createAuthSessionStoreStub('authenticated') },
    });
  });

  it('로그인한 사용자의 초안은 남기고 이전 사용자의 초안은 삭제한다', async () => {
    // 세션 만료로 남은 초안
    // Given
    di.draftService.save(createMemoDraftKey(CURRENT_USER_ID), { content: '내 초안' });
    di.draftService.save(createMemoDraftKey('user-2'), { content: '이전 사용자 초안' });

    // When
    await renderScreenHook(useClaimDeviceDataForUser, { di });

    // Then
    await waitFor(() =>
      expect(di.draftService.restore(createMemoDraftKey('user-2'))).toEqual({ status: 'empty' }),
    );
    expect(di.draftService.restore(createMemoDraftKey(CURRENT_USER_ID))).toEqual({
      status: 'restored',
      value: { content: '내 초안' },
    });
  });

  it('다른 계정의 검색·가져오기와 음성 설정만 지우고 내 기록과 다른 저장 키는 보존한다', async () => {
    // Given
    const storage = di.accountSyncStorage;
    const keys = [
      'aido_todo_recent_searches_v1',
      'aido_todo_import_last_v1',
      'aido_todo_import_session_v1',
      'aido_recognition_language_v1',
      'aido_offline_model_declined_v1',
    ];
    const owner = encodeURIComponent(CURRENT_USER_ID);
    for (const key of keys) {
      const suffix = key === 'aido_offline_model_declined_v1' ? ':ko-KR' : '';
      storage.set(`${key}:${owner}${suffix}`, 'mine');
      storage.set(`${key}:${owner}%3Aother${suffix}`, 'other');
    }
    storage.set('other:preserved', 'value');

    // When
    await renderScreenHook(useClaimDeviceDataForUser, { di });

    // Then
    await waitFor(() =>
      expect(storage.keys().filter((key) => storage.get(key) === 'other')).toHaveLength(0),
    );
    expect(storage.keys().filter((key) => storage.get(key) === 'mine')).toHaveLength(keys.length);
    expect(storage.get('other:preserved')).toBe('value');
  });

  it('로그인한 사용자의 빠른 말하기 기록은 남기고 이전 사용자의 것은 지운다', async () => {
    // Given
    const spokenAt = getNowInstant();
    di.quickVoiceDraftService.save(CURRENT_USER_ID, createSpokenDraft({ text: '내 말', spokenAt }));
    di.quickVoiceDraftService.save('user-2', createSpokenDraft({ spokenAt }));

    // When
    await renderScreenHook(useClaimDeviceDataForUser, { di });

    // Then
    await waitFor(() => expect(di.quickVoiceDraftService.find('user-2')).toBeNull());
    expect(di.quickVoiceDraftService.find(CURRENT_USER_ID)?.text).toBe('내 말');
  });

  it('로그인한 사용자를 오프라인 캐시 주인으로 정하고 이전 사용자의 캐시는 지운다', async () => {
    // 이전 사용자가 남긴 캐시
    // Given
    queryCacheStorage.setOwner('user-2');
    seedQueryCacheStorage(queryCacheStorage, '이전 사용자 캐시');

    // When
    await renderScreenHook(useClaimDeviceDataForUser, { di });

    // Then
    await waitFor(() => expect(queryCacheStorage.readSnapshot()).toBeNull());
    seedQueryCacheStorage(queryCacheStorage, '내 캐시');
    expect(queryCacheStorage.readSnapshot()).toContain('"buster":"내 캐시"');
  });

  it('복원한 캐시의 내 정보(지난 실행의 다른 계정)로는 주인을 정하지 않고 이번에 받은 내 정보를 기다린다', async () => {
    // Given
    // 저장소를 열지 못한 실행에서 user-2가 로그아웃하고 지금 계정이 로그인해, user-2의 내 정보 캐시가 복원됐다
    const meResponse = createPendingResponse(ok(createCurrentUserDto()));
    const httpClient = createHttpClientStub();
    httpClient.get.mockReturnValue(meResponse.response);
    const restoredClient = createTestQueryClient();
    restoredClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: 'user-2' }), {
      updatedAt: Date.now() - 60_000,
    });
    const restored = createTestDi({
      ports: { httpClient, queryClient: restoredClient },
      seeds: { authSessionStore: createAuthSessionStoreStub('authenticated') },
    });
    restored.draftService.save(createMemoDraftKey(CURRENT_USER_ID), { content: '내 초안' });

    // When
    await renderScreenHook(useClaimDeviceDataForUser, { di: restored });

    // Then
    expect(restored.draftService.restore(createMemoDraftKey(CURRENT_USER_ID))).toEqual({
      status: 'restored',
      value: { content: '내 초안' },
    });

    // When
    restored.draftService.save(createMemoDraftKey('user-2'), { content: '이전 사용자 초안' });
    meResponse.settle();

    // Then
    await waitFor(() =>
      expect(restored.draftService.restore(createMemoDraftKey('user-2'))).toEqual({
        status: 'empty',
      }),
    );
    expect(restored.draftService.restore(createMemoDraftKey(CURRENT_USER_ID)).status).toBe(
      'restored',
    );
  });

  it('키체인이 잠겨 초안 저장소를 열지 못한 실행에서 로그인해도 1시간 지난 녹음을 고아로 지우지 않는다', async () => {
    // Given
    // 재부팅 뒤 잠금 해제 전에 깨어나 초안 저장소를 열지 못했고, 같은 실행에서 잠금이 풀려 인증됐다
    const secureStorage = createMemoryKeyValueStorage();
    secureStorage.get.mockRejectedValue(new KeychainLockedError(new Error('locked')));
    const { draftStorage } = await openEncryptedStorage(secureStorage, null);
    const files = createLocalFileSystemFake();
    files.addFile(['voice-notes', CURRENT_USER_ID], 'draft-1-0.wav', {
      modifiedAtMs: Date.now() - 2 * HOUR_MS,
    });
    files.addFile(['voice-notes', 'user-2'], 'draft-9-0.wav');
    const httpClient = createHttpClientStub();
    httpClient.get.mockResolvedValue(ok(createCurrentUserDto()));
    const locked = createTestDi({
      ports: { httpClient, draftStorage, queryCacheStorage: null, localFileSystem: files },
      seeds: { authSessionStore: createAuthSessionStoreStub('authenticated') },
    });

    // When
    await renderScreenHook(useClaimDeviceDataForUser, { di: locked });

    // Then
    await waitFor(() =>
      expect(files.hasFile(['voice-notes', 'user-2'], 'draft-9-0.wav')).toBe(false),
    );
    expect(files.hasFile(['voice-notes', CURRENT_USER_ID], 'draft-1-0.wav')).toBe(true);
  });
});
