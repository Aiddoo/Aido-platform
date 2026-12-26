import { fail, ok, type Result } from '@src/core/errors/result';
import { HOUR_MS, SECOND_MS } from '@src/shared/constants/time-units';
import { getNowInstant } from '@src/shared/date/clock';
import { toEpochMs } from '@src/shared/date/instant';
import { type ApiError, NetworkError } from '@src/shared/errors';
import {
  createApiError,
  createAppLifecycleGatewayStub,
  createIdGeneratorStub,
  createNetworkStatusGatewayStub,
  createPendingResponse,
} from '@src/testing/core';
import { createDateKey } from '@src/testing/date-key';
import { setupFakeTimersPerTest } from '@src/testing/timers';

import { createSpokenVoiceNote } from '../__tests__/voice-note.fixtures';
import { createPlannedTodo, createVoicePlan } from '../__tests__/voice.fixtures';
import type { VoiceNoteDigestResult } from '../domains/voice-note-digest.model';
import { type VoiceNote, VoiceNotePolicy } from '../domains/voice-note.model';
import { type VoiceNoteDigestEvent, VoiceNoteDigestSession } from './voice-note-digest.session';

const ACCOUNT_ID = 'user-1';
const DRAFT_ID = 'draft-1';
const DIGEST: VoiceNoteDigestResult = {
  plan: createVoicePlan(createPlannedTodo()),
  title: '회의',
  summary: '요약이에요',
  keyPoints: [],
  featureQuota: null,
  isCharged: true,
};

type DigestAnswer = Promise<Result<VoiceNoteDigestResult, ApiError>>;

/** 녹음을 메모리에 둔다. `saveResult`로 저장 공간이 없는 기기를 흉내 낸다 */
function createDraftsFake(initialNotes: readonly VoiceNote[]) {
  const notes = new Map(initialNotes.map((note) => [`${note.draftId}`, note]));
  const drafts = {
    find: (_accountId: string, draftId: string) => notes.get(draftId) ?? null,
    findAll: () => [...notes.values()],
    save: jest.fn((_accountId: string, note: VoiceNote): 'saved' | 'memory-only' | 'failed' => {
      notes.set(note.draftId, note);
      return 'saved';
    }),
  };
  return { drafts, remove: (draftId: string) => notes.delete(draftId) };
}

function createSession(note: VoiceNote = createSpokenVoiceNote({ draftId: DRAFT_ID })) {
  const createVoiceNoteDigest = jest.fn(
    (_input: unknown, _idempotencyKey: string, _signal?: AbortSignal): DigestAnswer =>
      Promise.resolve(ok(DIGEST)),
  );
  const { drafts, remove } = createDraftsFake([note]);
  const appLifecycle = createAppLifecycleGatewayStub();
  const networkStatus = createNetworkStatusGatewayStub();
  const consentListeners = new Set<() => void>();
  let isWithdrawn = false;
  const session = new VoiceNoteDigestSession({
    voiceApi: { createVoiceNoteDigest },
    drafts,
    idGenerator: createIdGeneratorStub(),
    appLifecycle,
    networkStatus,
    aiConsent: {
      isWithdrawn: () => isWithdrawn,
      subscribe: (listener) => {
        consentListeners.add(listener);
        return () => consentListeners.delete(listener);
      },
    },
    now: getNowInstant,
    getTodayKey: () => createDateKey('2026-11-05'),
  });
  const events: VoiceNoteDigestEvent[] = [];
  session.subscribe((event) => events.push(event));

  return {
    session,
    createVoiceNoteDigest,
    drafts,
    appLifecycle,
    networkStatus,
    remove,
    findNote: () => drafts.find(ACCOUNT_ID, DRAFT_ID),
    getEventTypes: () => events.map(({ type }) => type),
    getSentKeys: () => createVoiceNoteDigest.mock.calls.map(([, key]) => key),
    withdrawConsent: () => {
      isWithdrawn = true;
      for (const listener of consentListeners) {
        listener();
      }
    },
    getSubscriptionCount: () =>
      appLifecycle.getListenerCount() + networkStatus.getListenerCount() + consentListeners.size,
  };
}

const createSentNote = () =>
  VoiceNotePolicy.withDigestSent(createSpokenVoiceNote({ draftId: DRAFT_ID }), {
    newIdempotencyKey: 'sent-key',
    now: getNowInstant(),
  });

const createFailedNote = () =>
  VoiceNotePolicy.withDigestStopped(createSentNote(), { reason: 'ai', isFreeOfCharge: true });

describe('VoiceNoteDigestSession', () => {
  setupFakeTimersPerTest();

  describe('정리하기', () => {
    it('키를 녹음에 남긴 뒤 보내고, 답이 오면 결과를 담고 구독을 놓는다', async () => {
      // Given
      const { session, createVoiceNoteDigest, findNote, getEventTypes, getSubscriptionCount } =
        createSession();
      let keyAtRequest: string | undefined;
      createVoiceNoteDigest.mockImplementation(async (_input, key) => {
        keyAtRequest = findNote()?.digestRequest?.idempotencyKey;
        expect(key).toBe(keyAtRequest);
        return ok(DIGEST);
      });

      // When
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(keyAtRequest).toBeDefined();
      expect(findNote()?.digest?.summary).toBe('요약이에요');
      expect(getEventTypes()).toEqual(['finished']);
      expect(getSubscriptionCount()).toBe(0);
    });

    it('두 번 눌러도 요청은 하나다', async () => {
      // Given
      const { session, createVoiceNoteDigest } = createSession();

      // When
      session.start(ACCOUNT_ID, DRAFT_ID);
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(1);
    });

    it('답을 받지 못하면 같은 키로 시각표대로 다시 묻는다', async () => {
      // Given
      const { session, createVoiceNoteDigest, getSentKeys, findNote } = createSession();
      const startedAt = toEpochMs(getNowInstant());
      const askedAtSeconds: number[] = [];
      createVoiceNoteDigest.mockImplementation(async () => {
        askedAtSeconds.push((toEpochMs(getNowInstant()) - startedAt) / SECOND_MS);
        throw new NetworkError();
      });

      // When
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(HOUR_MS);

      // Then
      expect(askedAtSeconds).toEqual([0, 5, 20, 60, 125, 250, 550, 850]);
      expect(new Set(getSentKeys()).size).toBe(1);
      expect(findNote()?.digestRequest?.status).toBe('sent');
    });

    it.each([
      ['바로 보내라고 해도 1초는 쉰다', 0, SECOND_MS],
      ['125초까지는 기다린다', 125 * SECOND_MS, 125 * SECOND_MS],
    ])('너무 자주 물었을 때: %s', async (_case, retryAfterMs, expectedDelayMs) => {
      // Given
      const { session, createVoiceNoteDigest } = createSession();
      createVoiceNoteDigest.mockResolvedValueOnce(
        fail(createApiError('SYS_0004', { status: 429, retryAfterMs })),
      );
      session.start(ACCOUNT_ID, DRAFT_ID);

      // When
      await jest.advanceTimersByTimeAsync(expectedDelayMs - 1);
      const countBefore = createVoiceNoteDigest.mock.calls.length;
      await jest.advanceTimersByTimeAsync(1);

      // Then
      expect(countBefore).toBe(1);
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(2);
    });

    it('차감한 결과를 저장하지 못하면 키를 둔 채 기다렸다가 같은 결과를 다시 받는다', async () => {
      // Given
      const { session, drafts, appLifecycle, findNote, getSentKeys } = createSession();
      session.start(ACCOUNT_ID, DRAFT_ID);
      drafts.save.mockImplementationOnce(() => 'failed');
      await jest.advanceTimersByTimeAsync(0);
      const statusBefore = findNote()?.digestRequest?.status;

      // When
      appLifecycle.emit('active');
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(statusBefore).toBe('sent');
      expect(findNote()?.digest?.summary).toBe('요약이에요');
      expect(new Set(getSentKeys()).size).toBe(1);
    });
  });

  describe('멈추기', () => {
    it.each([
      ['125초보다 오래 기다리라고 하면', 125 * SECOND_MS + 1],
      ['얼마나 기다릴지 모르면', null],
    ])('너무 자주 물었을 때 %s 사람에게 맡긴다', async (_case, retryAfterMs) => {
      // Given
      const { session, createVoiceNoteDigest, findNote } = createSession();
      createVoiceNoteDigest.mockResolvedValue(
        fail(createApiError('SYS_0004', { status: 429, retryAfterMs })),
      );

      // When
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(HOUR_MS);

      // Then
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(1);
      expect(findNote()?.digestRequest).toMatchObject({ failure: 'rate-limited' });
    });

    it('서버가 실패로 답하면 까닭을 남기고 스스로 다시 보내지 않는다', async () => {
      // Given
      const { session, createVoiceNoteDigest, findNote, getEventTypes } = createSession();
      createVoiceNoteDigest.mockResolvedValue(
        fail(createApiError('AI_1302', { details: { charged: false } })),
      );

      // When
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(HOUR_MS);

      // Then
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(1);
      expect(findNote()?.digestRequest).toMatchObject({ status: 'failed', failure: 'ai' });
      expect(getEventTypes()).toEqual(['stopped']);
    });

    it('서버가 모르는 키라고 하면 키를 버려 정리하기 전으로 돌린다', async () => {
      // Given
      const { session, createVoiceNoteDigest, findNote } = createSession();
      createVoiceNoteDigest.mockResolvedValue(fail(createApiError('AI_1318')));

      // When
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(findNote()?.digestRequest).toBeNull();
    });

    it('기다리는 사이 동의를 거두면 다시 묻지 않고 키는 남긴다', async () => {
      // Given
      const { session, createVoiceNoteDigest, withdrawConsent, findNote } = createSession();
      createVoiceNoteDigest.mockRejectedValue(new NetworkError());
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(0);

      // When
      withdrawConsent();
      await jest.advanceTimersByTimeAsync(HOUR_MS);

      // Then
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(1);
      expect(findNote()?.digestRequest).toMatchObject({ failure: 'consent' });
    });

    it('기다리는 사이 녹음을 지우면 늦은 답으로 되살리지 않는다', async () => {
      // Given
      const { session, createVoiceNoteDigest, remove, findNote, getSubscriptionCount } =
        createSession();
      const answer = createPendingResponse(ok(DIGEST));
      createVoiceNoteDigest.mockReturnValue(answer.response);
      session.start(ACCOUNT_ID, DRAFT_ID);

      // When
      remove(DRAFT_ID);
      answer.settle();
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(findNote()).toBeNull();
      expect(getSubscriptionCount()).toBe(0);
    });

    it('로그아웃하면 요청을 끊고 타이머와 구독을 놓으며 늦은 답을 버린다', async () => {
      // Given
      const { session, createVoiceNoteDigest, findNote, getSubscriptionCount, getEventTypes } =
        createSession();
      const answer = createPendingResponse(ok(DIGEST));
      createVoiceNoteDigest.mockReturnValue(answer.response);
      session.start(ACCOUNT_ID, DRAFT_ID);

      // When
      session.dispose();
      answer.settle();
      await jest.advanceTimersByTimeAsync(HOUR_MS);

      // Then
      expect(createVoiceNoteDigest.mock.calls[0]?.[2]?.aborted).toBe(true);
      expect(findNote()?.digest).toBeNull();
      expect(getEventTypes()).toEqual([]);
      expect(getSubscriptionCount()).toBe(0);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('다음 물음을 기다리다 로그아웃하면 앱에 돌아와도 묻지 않고 키는 남긴다', async () => {
      // Given
      const { session, createVoiceNoteDigest, appLifecycle, findNote, getSubscriptionCount } =
        createSession();
      createVoiceNoteDigest.mockRejectedValue(new NetworkError());
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(SECOND_MS);

      // When
      session.dispose();
      const timerCount = jest.getTimerCount();
      appLifecycle.emit('active');
      await jest.advanceTimersByTimeAsync(HOUR_MS);

      // Then
      expect(timerCount).toBe(0);
      expect(getSubscriptionCount()).toBe(0);
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(1);
      expect(findNote()?.digestRequest?.status).toBe('sent');
    });
  });

  describe('앱이 뒤로 갔을 때', () => {
    it('다음 물음을 멈추고 돌아오면 같은 키로 바로 묻는다', async () => {
      // Given
      const { session, createVoiceNoteDigest, appLifecycle, getSentKeys, findNote } =
        createSession();
      createVoiceNoteDigest.mockRejectedValueOnce(new NetworkError());
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(SECOND_MS);

      // When
      appLifecycle.emit('background');
      const timerCountInBackground = jest.getTimerCount();
      await jest.advanceTimersByTimeAsync(HOUR_MS);
      const countInBackground = createVoiceNoteDigest.mock.calls.length;
      appLifecycle.emit('active');
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(timerCountInBackground).toBe(0);
      expect(countInBackground).toBe(1);
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(2);
      expect(new Set(getSentKeys()).size).toBe(1);
      expect(findNote()?.digest?.summary).toBe('요약이에요');
    });

    it('뒤에 있는 동안 끊긴 요청은 돌아온 뒤에 다시 묻는다', async () => {
      // Given
      const { session, createVoiceNoteDigest, appLifecycle } = createSession();
      const cutOff = createPendingResponse(null);
      createVoiceNoteDigest.mockReturnValueOnce(
        cutOff.response.then(() => {
          throw new NetworkError();
        }),
      );
      session.start(ACCOUNT_ID, DRAFT_ID);
      appLifecycle.emit('background');

      // When
      cutOff.settle();
      await jest.advanceTimersByTimeAsync(HOUR_MS);
      const countInBackground = createVoiceNoteDigest.mock.calls.length;
      appLifecycle.emit('active');
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(countInBackground).toBe(1);
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(2);
    });

    it('돌아온 뒤에 끊긴 것을 알아도 시각표를 처음부터 써 5초 뒤에 묻는다', async () => {
      // Given
      const { session, createVoiceNoteDigest, appLifecycle } = createSession();
      const cutOff = createPendingResponse(null);
      createVoiceNoteDigest.mockReturnValueOnce(
        cutOff.response.then(() => {
          throw new NetworkError();
        }),
      );
      session.start(ACCOUNT_ID, DRAFT_ID);
      appLifecycle.emit('background');
      await jest.advanceTimersByTimeAsync(HOUR_MS);

      // When
      appLifecycle.emit('active');
      cutOff.settle();
      await jest.advanceTimersByTimeAsync(5 * SECOND_MS - 1);
      const countBefore = createVoiceNoteDigest.mock.calls.length;
      await jest.advanceTimersByTimeAsync(1);

      // Then
      expect(countBefore).toBe(1);
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(2);
    });

    it('뒤에 있던 앱을 완료 알림으로 열어도 요청은 하나다', async () => {
      // Given
      const { session, createVoiceNoteDigest, appLifecycle } = createSession();
      createVoiceNoteDigest.mockRejectedValueOnce(new NetworkError());
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(0);
      appLifecycle.emit('background');

      // When
      session.askAgain(ACCOUNT_ID, DRAFT_ID);
      appLifecycle.emit('active');
      session.askAgain(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(2);
    });
  });

  describe('이어 가기', () => {
    it('끊긴 동안에는 묻지 않고 다시 연결되면 바로 묻는다', async () => {
      // Given
      const { session, createVoiceNoteDigest, networkStatus, findNote } = createSession();
      createVoiceNoteDigest.mockImplementationOnce(async () => {
        networkStatus.emit(false);
        throw new NetworkError();
      });
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(HOUR_MS);
      const countWhileOffline = createVoiceNoteDigest.mock.calls.length;

      // When
      networkStatus.emit(true);
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(countWhileOffline).toBe(1);
      expect(findNote()?.digest?.summary).toBe('요약이에요');
    });

    it('앱을 다시 켜면 답을 모르는 정리를 같은 키로 잇는다', async () => {
      // Given
      const { session, getSentKeys, findNote } = createSession(createSentNote());

      // When
      session.resume(ACCOUNT_ID);
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(getSentKeys()).toEqual(['sent-key']);
      expect(findNote()?.digest?.summary).toBe('요약이에요');
    });

    it('꺼진 앱을 완료 알림으로 열어 잇기와 알림이 겹쳐도 요청은 하나다', async () => {
      // Given
      const { session, getSentKeys, findNote } = createSession(createSentNote());

      // When
      session.resume(ACCOUNT_ID);
      session.askAgain(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(getSentKeys()).toEqual(['sent-key']);
      expect(findNote()?.digest?.summary).toBe('요약이에요');
    });

    it('앱을 다시 켜도 실패로 끝난 정리는 스스로 보내지 않는다', async () => {
      // Given
      const { session, createVoiceNoteDigest } = createSession(createFailedNote());

      // When
      session.resume(ACCOUNT_ID);
      await jest.advanceTimersByTimeAsync(HOUR_MS);

      // Then
      expect(createVoiceNoteDigest).not.toHaveBeenCalled();
    });

    it('하루가 지난 정리는 보내지 않고 정리하지 못했다고 남긴다', async () => {
      // Given
      const { session, createVoiceNoteDigest, findNote } = createSession(createSentNote());
      jest.advanceTimersByTime(24 * HOUR_MS);

      // When
      session.resume(ACCOUNT_ID);

      // Then
      expect(createVoiceNoteDigest).not.toHaveBeenCalled();
      expect(findNote()?.digestRequest).toMatchObject({ status: 'failed', failure: 'no-answer' });
    });

    it('완료 푸시를 받으면 실패로 끝난 정리도 같은 키로 한 번 묻는다', async () => {
      // Given
      const { session, getSentKeys, findNote } = createSession(createFailedNote());

      // When
      session.askAgain(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(getSentKeys()).toEqual(['sent-key']);
      expect(findNote()?.digest?.summary).toBe('요약이에요');
    });

    it('완료 푸시를 받으면 다음 물음을 기다리지 않고 바로 묻는다', async () => {
      // Given
      const { session, createVoiceNoteDigest, findNote } = createSession();
      createVoiceNoteDigest.mockRejectedValueOnce(new NetworkError());
      session.start(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(SECOND_MS);

      // When
      session.askAgain(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(createVoiceNoteDigest).toHaveBeenCalledTimes(2);
      expect(findNote()?.digest?.summary).toBe('요약이에요');
    });

    it('정리를 보낸 적이 없는 녹음은 완료 푸시가 와도 보내지 않는다', async () => {
      // Given
      const { session, createVoiceNoteDigest } = createSession();

      // When
      session.askAgain(ACCOUNT_ID, DRAFT_ID);
      await jest.advanceTimersByTimeAsync(0);

      // Then
      expect(createVoiceNoteDigest).not.toHaveBeenCalled();
    });
  });
});
