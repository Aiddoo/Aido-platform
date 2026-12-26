import { ok } from '@src/core/errors/result';
import { createMarkReadResponseDto } from '@src/features/notification/__tests__/notification.fixtures';
import type { PushNotification } from '@src/features/notification/domains/push-notification.model';
import { createSpokenVoiceNote } from '@src/features/voice/__tests__/voice-note.fixtures';
import { createVoiceNoteDigestDto } from '@src/features/voice/__tests__/voice.fixtures';
import {
  createAppLifecycleGatewayStub,
  createHttpClientStub,
  createTestDi,
  createVoiceNoteStorageFake,
} from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { act, waitFor } from '@testing-library/react-native';

import { useVoiceNotePush } from './use-voice-note-push';

const ACCOUNT_ID = 'user-1';
const DRAFT_ID = 'draft-1';
const OTHER_PHONE_DRAFT_ID = 'draft-on-other-phone';

function createDigestReadyPush(noteId: string): PushNotification {
  return {
    notificationId: 7,
    type: 'VOICE_NOTE_DIGEST_READY',
    target: { kind: 'VOICE_NOTE', noteId },
    marketingOptOutToken: null,
    actionType: 'DEEP_LINK',
    campaignKey: null,
    variantId: null,
    purpose: null,
  };
}

/** 정리를 보내고 답을 받지 못한 녹음이 이 휴대폰에 있다 */
async function setup() {
  const httpClient = createHttpClientStub();
  httpClient.post.mockResolvedValue(ok(createVoiceNoteDigestDto()));
  httpClient.patch.mockResolvedValue(ok(createMarkReadResponseDto()));
  const appLifecycle = createAppLifecycleGatewayStub();
  const di = createTestDi({
    ports: { httpClient, appLifecycle, ...createVoiceNoteStorageFake().ports },
  });
  di.voiceNoteDraftRepository.save(
    ACCOUNT_ID,
    createSpokenVoiceNote({
      draftId: DRAFT_ID,
      digestRequest: { idempotencyKey: 'sent-key', status: 'sent' },
    }),
  );
  const { result } = await renderScreenHook(() => useVoiceNotePush(ACCOUNT_ID), { di });

  return {
    httpClient,
    appLifecycle,
    receive: (noteId: string) =>
      act(async () => result.current.onReceived(createDigestReadyPush(noteId))),
    isShownInApp: (noteId: string) =>
      result.current.isShownInApp(createDigestReadyPush(noteId).target),
    findSummary: () => di.voiceNoteDraftRepository.find(ACCOUNT_ID, DRAFT_ID)?.digest?.summary,
  };
}

describe('useVoiceNotePush', () => {
  it('앱을 보는 중이면 배너 없이 보낸 키로 결과를 받고 알림은 읽은 것으로 둔다', async () => {
    // Given
    const { httpClient, receive, isShownInApp, findSummary } = await setup();

    // When
    await receive(DRAFT_ID);

    // Then
    expect(isShownInApp(DRAFT_ID)).toBe(true);
    await waitFor(() => expect(findSummary()).toBe('요약이에요'));
    expect(httpClient.post.mock.calls[0]?.[2]?.headers?.['Idempotency-Key']).toBe('sent-key');
    await waitFor(() =>
      expect(httpClient.patch.mock.calls.map(([path]) => path)).toEqual([
        'v1/notifications/7/read',
      ]),
    );
  });

  it('앱이 뒤에 있으면 묻지 않고 돌아온 뒤에 한 번 묻는다', async () => {
    // Given
    const { httpClient, appLifecycle, receive, findSummary } = await setup();
    appLifecycle.emit('background');

    // When
    await receive(DRAFT_ID);
    const countInBackground = httpClient.post.mock.calls.length;
    await act(async () => appLifecycle.emit('active'));

    // Then
    expect(countInBackground).toBe(0);
    await waitFor(() => expect(findSummary()).toBe('요약이에요'));
    expect(httpClient.post).toHaveBeenCalledTimes(1);
  });

  it('이미 결과를 받은 녹음의 알림이 다시 오면 서버에 다시 묻지 않는다', async () => {
    // Given
    const { httpClient, receive, isShownInApp, findSummary } = await setup();
    await receive(DRAFT_ID);
    await waitFor(() => expect(findSummary()).toBe('요약이에요'));

    // When
    await receive(DRAFT_ID);

    // Then
    expect(isShownInApp(DRAFT_ID)).toBe(true);
    expect(httpClient.post).toHaveBeenCalledTimes(1);
  });

  it('다른 휴대폰에서 녹음한 것이면 배너로 알리고 묻지도 읽지도 않는다', async () => {
    // Given
    const { httpClient, receive, isShownInApp } = await setup();

    // When
    await receive(OTHER_PHONE_DRAFT_ID);

    // Then
    expect(isShownInApp(OTHER_PHONE_DRAFT_ID)).toBe(false);
    expect(httpClient.post).not.toHaveBeenCalled();
    expect(httpClient.patch).not.toHaveBeenCalled();
  });
});
