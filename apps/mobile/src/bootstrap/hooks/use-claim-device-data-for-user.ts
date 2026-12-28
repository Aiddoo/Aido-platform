import {
  useDraftService,
  useQueryCacheStorage,
  useQuickVoiceDraftService,
  useVoiceNoteDigestSession,
  useVoiceNoteStorageService,
} from '@src/bootstrap/providers/di-context';
import type { EnumerableSyncStorage } from '@src/core/ports/sync-storage';
import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import {
  selectAccountId,
  useGetMeQueryOptions,
} from '@src/features/identity/user/queries/user.queries';
import { lastTodoImportIdsStoredValue } from '@src/features/planning/todo-import/schemas/todo-import-last-storage.schema';
import { todoImportSessionStoredValue } from '@src/features/planning/todo-import/schemas/todo-import-session-storage.schema';
import { todoSearchHistoryStoredValue } from '@src/features/planning/todo/schemas/todo-search-history-storage.schema';
import { offlineModelDeclinedStoredValue } from '@src/features/voice/schemas/offline-model-declined-storage.schema';
import { quickVoiceDraftStoredValue } from '@src/features/voice/schemas/quick-voice-draft-storage.schema';
import { recognitionLanguageStoredValue } from '@src/features/voice/schemas/recognition-language-storage.schema';
import { getNowInstant } from '@src/shared/date/clock';
import { toEpochMs } from '@src/shared/date/instant';
import { useAccountSyncStorage } from '@src/shared/di/shared-di-context';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

const accountPrefixes = new Set(
  [
    todoSearchHistoryStoredValue,
    todoImportSessionStoredValue,
    lastTodoImportIdsStoredValue,
    quickVoiceDraftStoredValue,
    recognitionLanguageStoredValue,
    offlineModelDeclinedStoredValue,
  ].map((definition) => definition.accountPrefix),
);

function removePreviousAccountValues(
  storage: Pick<EnumerableSyncStorage, 'keys' | 'remove'>,
  accountId: string,
) {
  const currentOwner = encodeURIComponent(accountId);
  for (const key of storage.keys()) {
    const [prefix, owner] = key.split(':', 2);
    if (prefix != null && owner != null && accountPrefixes.has(prefix) && owner !== currentOwner) {
      storage.remove(key);
    }
  }
}

/** 복원한 조회 캐시의 내 정보는 지난 실행의 다른 계정일 수 있어 이 마운트 뒤에 받은 내 정보로만 주인을 정한다 */
export function useClaimDeviceDataForUser(): string | null {
  const status = useAuthStatus();
  const accountStorage = useAccountSyncStorage();
  const draftService = useDraftService();
  const queryCacheStorage = useQueryCacheStorage();
  const quickVoiceDraftService = useQuickVoiceDraftService();
  const voiceNoteStorageService = useVoiceNoteStorageService();
  const voiceNoteDigestSession = useVoiceNoteDigestSession();
  const isAuthenticated = status === 'authenticated';
  const [mountedAtMs] = useState(() => toEpochMs(getNowInstant()));
  const { data: latestAccountId, dataUpdatedAt } = useQuery({
    ...useGetMeQueryOptions(),
    enabled: isAuthenticated,
    throwOnError: false,
    select: selectAccountId,
  });
  const accountId =
    isAuthenticated && mountedAtMs <= dataUpdatedAt ? (latestAccountId ?? null) : null;

  useEffect(() => {
    if (accountId != null) {
      draftService.removeAllExceptOwner(accountId);
      queryCacheStorage.setOwner(accountId);
      quickVoiceDraftService.flush();
      removePreviousAccountValues(accountStorage, accountId);
      quickVoiceDraftService.removeExpired(accountId);
      voiceNoteStorageService.removeAllExceptOwner(accountId);
      voiceNoteStorageService.removeExpiredRecordings(accountId);
      voiceNoteDigestSession.resume(accountId);
    }
  }, [
    accountId,
    accountStorage,
    draftService,
    queryCacheStorage,
    quickVoiceDraftService,
    voiceNoteDigestSession,
    voiceNoteStorageService,
  ]);

  return accountId;
}
