import '@src/shared/i18n/init';
import { AI_DATA_SHARING_CONSENT } from '@aido/api/vocabulary';
import { fail, ok } from '@src/core/errors/result';
import { createEntitlementSnapshot } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { ENTITLEMENT_QUERY_KEYS } from '@src/features/billing/subscription/queries/entitlement-query-keys';
import { createAllSeenCoachmarkStorage } from '@src/features/device/coachmark/__tests__/coachmark.fixtures';
import { createConsent } from '@src/features/identity/consent/__tests__/consent.fixtures';
import { CONSENT_QUERY_KEYS } from '@src/features/identity/consent/queries/consent-query-keys';
import { ServerError } from '@src/shared/errors';
import { Text } from '@src/shared/ui';
import {
  createHttpClientStub,
  createAppLoggerStub,
  createMemoryKeyValueStorage,
  createTestDi,
  createTestQueryClient,
  createVoiceNoteStorageFake,
  createApiError,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Pressable } from 'react-native';

import { createSpokenVoiceNote } from '../__tests__/voice-note.fixtures';
import { createVoiceNoteDigestDto } from '../__tests__/voice.fixtures';
import { useVoiceNoteDigest } from './use-voice-note-digest';

const ACCOUNT_ID = 'user-1';
const DRAFT_ID = 'draft-1';

/** AI 업체 장애는 503이라 HTTP 클라이언트가 서버 코드와 details를 실은 ServerError로 던진다 */
const aiUnavailable = (details: Record<string, unknown> | null) =>
  new ServerError(503, { serverCode: 'AI_1301', details, requestId: null, request: null });
let logger: ReturnType<typeof createAppLoggerStub>;

beforeEach(() => {
  logger = createAppLoggerStub();
});

function DigestProbe() {
  const { digest, isUnsaved } = useVoiceNoteDigest({
    accountId: ACCOUNT_ID,
    draftId: DRAFT_ID,
  });

  return (
    <>
      <Pressable testID="digest" onPress={() => digest()} />
      <Text testID="unsaved">{String(isUnsaved)}</Text>
    </>
  );
}

async function renderDigest({ isStorageOpen = true }: { isStorageOpen?: boolean } = {}) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockReturnValue(new Promise(() => undefined));
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(ENTITLEMENT_QUERY_KEYS.snapshot(), createEntitlementSnapshot());
  // 이 기기는 동의한 것으로 알고, 거둔 것은 서버 답으로 안다
  queryClient.setQueryData(
    CONSENT_QUERY_KEYS.detail(),
    createConsent({
      aiDataSharingDecision: 'AGREED',
      aiDataSharingConsentVersion: AI_DATA_SHARING_CONSENT.VERSION,
    }),
  );
  const voice = createVoiceNoteStorageFake();
  const di = createTestDi({
    ports: {
      httpClient,
      queryClient,
      syncStorage: createAllSeenCoachmarkStorage(ACCOUNT_ID).syncStorage,
      storage: createMemoryKeyValueStorage(),
      ...voice.ports,
      ...(!isStorageOpen && { queryCacheStorage: null }),
      logger,
    },
  });
  di.voiceNoteDraftRepository.save(ACCOUNT_ID, createSpokenVoiceNote({ draftId: DRAFT_ID }));

  await renderScreen(<DigestProbe />, { di, withLocalDate: true, withOverlay: true });

  const findNote = () => di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID);
  return { httpClient, findNote, draftStorage: voice.ports.draftStorage };
}

const AGREED_CONSENT_DTO = {
  aiDataSharingDecision: 'AGREED',
  aiDataSharingAgreedAt: '2026-11-05T00:00:00.000Z',
  aiDataSharingConsentVersion: AI_DATA_SHARING_CONSENT.VERSION,
};

describe('useVoiceNoteDigest', () => {
  it('정리에 성공하면 요약과 카드 초안을 기기 초안에 담는다', async () => {
    // Given
    const { httpClient, findNote } = await renderDigest();
    httpClient.post.mockResolvedValue(ok(createVoiceNoteDigestDto()));

    // When
    await fireEvent.press(screen.getByTestId('digest'));

    // Then
    await waitFor(() => expect(findNote()?.digest?.summary).toBe('요약이에요'));
    expect(httpClient.post.mock.calls[0]?.[0]).toBe('v1/voice-notes/digest');
  });

  it('동의 안내에서 나중에를 누르면 키를 남기고 다시 정리하면 안내를 다시 띄워 같은 키로 이어 간다', async () => {
    // Given
    const { httpClient, findNote } = await renderDigest();
    httpClient.post.mockResolvedValueOnce(
      fail(createApiError('AI_1311', { message: '동의 필요' })),
    );
    fireEvent.press(screen.getByTestId('digest')).catch(() => undefined);
    await screen.findByTestId('ai-consent-sheet');
    fireEvent.press(screen.getByTestId('ai-consent-later')).catch(() => undefined);
    await waitFor(() => expect(screen.queryByTestId('ai-consent-sheet')).toBeNull());
    const stoppedRequest = findNote()?.digestRequest;
    // 거절이 이 기기의 동의를 미응답으로 돌려, 다시 누르면 보내기 전에 묻는다
    httpClient.post.mockResolvedValueOnce(ok(createVoiceNoteDigestDto()));
    httpClient.patch.mockResolvedValue(ok(AGREED_CONSENT_DTO));

    // When
    fireEvent.press(screen.getByTestId('digest')).catch(() => undefined);
    await screen.findByTestId('ai-consent-sheet');
    fireEvent.press(screen.getByTestId('ai-consent-agree')).catch(() => undefined);

    // Then
    await waitFor(() => expect(findNote()?.digest?.summary).toBe('요약이에요'));
    expect(stoppedRequest).toMatchObject({ status: 'failed', failure: 'consent' });
    const sentKeys = httpClient.post.mock.calls.map(
      (call) => call[2]?.headers?.['Idempotency-Key'],
    );
    expect(sentKeys).toEqual([stoppedRequest?.idempotencyKey, stoppedRequest?.idempotencyKey]);
  });

  it('차감되지 않은 실패면 글자를 그대로 두고 그 사실을 녹음에 남긴다', async () => {
    // Given
    const { httpClient, findNote } = await renderDigest();
    httpClient.post.mockRejectedValue(aiUnavailable({ charged: false }));

    // When
    await fireEvent.press(screen.getByTestId('digest'));

    // Then
    await waitFor(() =>
      expect(findNote()?.digestRequest).toMatchObject({ failure: 'ai', isFreeOfCharge: true }),
    );
    expect(findNote()?.sentences).toHaveLength(1);
  });

  it.each<{ scenario: string; isStorageOpen: boolean; isDiskFull: boolean }>([
    { scenario: '저장 공간이 없어 키를 쓰지 못하면', isStorageOpen: true, isDiskFull: true },
    { scenario: '암호화 저장소를 열지 못한 실행이면', isStorageOpen: false, isDiskFull: false },
  ])(
    '$scenario 두 번 차감될 수 있는 요청을 보내지 않고 알린다',
    async ({ isStorageOpen, isDiskFull }) => {
      // Given
      const { httpClient, findNote, draftStorage } = await renderDigest({ isStorageOpen });
      if (isDiskFull) {
        draftStorage.set.mockImplementation(() => {
          throw new Error('disk full');
        });
      }

      // When
      await fireEvent.press(screen.getByTestId('digest'));

      // Then
      await waitFor(() => expect(screen.getByTestId('unsaved')).toHaveTextContent('true'));
      expect(httpClient.post).not.toHaveBeenCalled();
      expect(findNote()?.sentences).toHaveLength(1);
    },
  );
});
