import {
  useDraftService,
  useQueryCacheStorage,
  useQuickVoiceDraftService,
  useVoiceNoteDigestSession,
  useVoiceNoteStorageService,
} from '@src/bootstrap/providers/di-context';
import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import {
  selectAccountId,
  useGetMeQueryOptions,
} from '@src/features/identity/user/queries/user.queries';
import { getNowInstant } from '@src/shared/date/clock';
import { toEpochMs } from '@src/shared/date/instant';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

/** 복원한 조회 캐시의 내 정보는 지난 실행의 다른 계정일 수 있어 이 마운트 뒤에 받은 내 정보로만 주인을 정한다 */
export function useClaimDeviceDataForUser(): string | null {
  const status = useAuthStatus();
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
      quickVoiceDraftService.removeAllExceptOwner(accountId);
      quickVoiceDraftService.removeExpired(accountId);
      voiceNoteStorageService.removeAllExceptOwner(accountId);
      voiceNoteStorageService.removeExpiredRecordings(accountId);
      voiceNoteDigestSession.resume(accountId);
    }
  }, [
    accountId,
    draftService,
    queryCacheStorage,
    quickVoiceDraftService,
    voiceNoteDigestSession,
    voiceNoteStorageService,
  ]);

  return accountId;
}
