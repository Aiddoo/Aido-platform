import { createAppLoggerStub, createMemorySyncStorage } from '@src/testing/core';
import { setupFakeTimersPerTest } from '@src/testing/timers';

import {
  createSpokenVoiceNote,
  createVoiceNoteSentence,
  RELEASED_VOICE_NOTE_DRAFTS,
} from '../__tests__/voice-note.fixtures';
import { VOICE_LOG_EVENT } from '../constants/voice-log-events';
import { VOICE_NOTE_DRAFT_SAVE_DEBOUNCE_MS } from '../constants/voice-note.constants';
import { VoiceNotePolicy } from '../domains/voice-note.model';
import { createVoiceNoteDraftRepository } from './voice-note-draft.repository';

const STORED_NOTE = {
  draftId: 'draft-1',
  locale: 'ko-KR',
  createdAt: '2026-11-06T00:00:00.000Z',
  durationMs: 1_000,
  sentences: [],
  recordings: [],
  digest: null,
  digestRequest: null,
  planDraft: {
    omittedTodoCount: 0,
    form: {
      actions: [
        {
          type: 'create-todo',
          actionId: 'a1',
          title: '보고서 쓰기',
          startDate: '2026-11-10',
          endDate: null,
          scheduledTime: null,
          repeat: null,
          visibility: null,
          items: [],
          categoryId: 1,
          duplicateOfTodoId: null,
          isSelected: true,
        },
      ],
    },
  },
  planApplyRequest: null,
  appliedAt: null,
  appliedTodoCount: null,
  memoSaveRequest: null,
  memoSavedAt: null,
};

function createRepository({ isStorageOpen = true }: { isStorageOpen?: boolean } = {}) {
  const storage = createMemorySyncStorage();
  const logger = createAppLoggerStub();
  const repository = createVoiceNoteDraftRepository({ storage, isStorageOpen, logger });

  return { storage, logger, repository };
}

describe('VoiceNoteDraftRepository', () => {
  setupFakeTimersPerTest();

  it('저장한 초안을 같은 계정에서 그대로 복원한다', () => {
    // Given
    const { repository } = createRepository();
    const note = createSpokenVoiceNote();

    // When
    repository.save('user-1', note);

    // Then
    expect(repository.find('user-1', note.draftId)).toEqual(note);
  });

  it('다른 계정의 초안은 읽지도 목록에 넣지도 않는다', () => {
    // Given
    const { repository } = createRepository();
    repository.save('user-1', createSpokenVoiceNote());

    // When
    const found = repository.find('user-2', 'draft-1');
    const all = repository.findAll('user-2');

    // Then
    expect(found).toBeNull();
    expect(all).toEqual([]);
  });

  it('계정 id가 다른 계정 id로 시작해도 초안이 섞이지 않는다', () => {
    // Given
    const { repository } = createRepository();
    repository.save('1', createSpokenVoiceNote());
    repository.save('10', createSpokenVoiceNote());

    // When
    const all = repository.findAll('1');

    // Then
    expect(all).toHaveLength(1);
  });

  it('문장이 이어서 들어오면 마지막 상태로 한 번만 쓴다', () => {
    // Given
    const { storage, repository } = createRepository();
    const note = createSpokenVoiceNote();
    const superseded = jest.fn(() => note);

    // When
    repository.scheduleSave('user-1', note.draftId, superseded);
    repository.scheduleSave('user-1', note.draftId, () =>
      VoiceNotePolicy.withSentences(note, [createVoiceNoteSentence()], 1_000),
    );
    repository.scheduleSave('user-1', note.draftId, () =>
      VoiceNotePolicy.withSentences(
        note,
        [createVoiceNoteSentence(), createVoiceNoteSentence()],
        2_000,
      ),
    );
    jest.advanceTimersByTime(VOICE_NOTE_DRAFT_SAVE_DEBOUNCE_MS);

    // Then
    expect(superseded).not.toHaveBeenCalled();
    expect(storage.set).toHaveBeenCalledTimes(1);
    expect(repository.find('user-1', note.draftId)?.sentences).toHaveLength(2);
  });

  it('모아 둔 쓰기는 시간이 지나기 전에도 flush로 끝낼 수 있다', () => {
    // Given
    const { repository } = createRepository();
    const note = createSpokenVoiceNote();
    repository.scheduleSave('user-1', note.draftId, () => note);

    // When
    repository.flush('user-1', note.draftId);

    // Then
    expect(repository.find('user-1', note.draftId)).toEqual(note);
  });

  it('지운 초안은 모아 둔 쓰기가 뒤늦게 되살리지 않는다', () => {
    // Given
    const { repository } = createRepository();
    const note = createSpokenVoiceNote();
    repository.scheduleSave('user-1', note.draftId, () => note);

    // When
    repository.remove('user-1', note.draftId);
    jest.advanceTimersByTime(VOICE_NOTE_DRAFT_SAVE_DEBOUNCE_MS);

    // Then
    expect(repository.find('user-1', note.draftId)).toBeNull();
  });

  it.each([
    { reason: 'invalid-json', raw: '{"draftId":' },
    { reason: 'schema-mismatch', raw: JSON.stringify({ draftId: 'draft-1' }) },
  ])('읽지 못하는 초안($reason)은 지우지 않고 두며 실패는 한 번만 남긴다', ({ reason, raw }) => {
    // Given
    const { storage, logger, repository } = createRepository();
    const key = 'aido_voice_note_draft_v1:user-1:draft-1';
    storage.set(key, raw);

    // When
    const found = repository.find('user-1', 'draft-1');
    const all = repository.findAll('user-1');

    // Then
    expect(found).toBeNull();
    expect(all).toEqual([]);
    expect(storage.get(key)).toBe(raw);
    expect(repository.findUnreadableDraftIds('user-1')).toEqual(['draft-1']);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      VOICE_LOG_EVENT.DRAFT_RESTORE_FAILED,
      expect.objectContaining({ reason }),
    );
  });

  describe('저장한 결과', () => {
    it.each([
      { scenario: '암호화 저장소를 연 실행', isStorageOpen: true, expected: 'saved' },
      { scenario: '열지 못한 실행', isStorageOpen: false, expected: 'memory-only' },
    ])('$scenario이면 $expected다', ({ isStorageOpen, expected }) => {
      // Given
      const { repository } = createRepository({ isStorageOpen });

      // When
      const result = repository.save('user-1', createSpokenVoiceNote());

      // Then
      expect(result).toBe(expected);
    });

    it('저장 공간이 없으면 바로 쓰기는 failed를 돌려주고 모아 쓰기는 부른 쪽에 알린다', () => {
      // Given
      const { storage, repository } = createRepository();
      storage.set.mockImplementation(() => {
        throw new Error('disk full');
      });
      const onFailed = jest.fn();

      // When
      const result = repository.save('user-1', createSpokenVoiceNote());
      repository.scheduleSave('user-1', 'draft-1', () => createSpokenVoiceNote(), onFailed);
      jest.advanceTimersByTime(VOICE_NOTE_DRAFT_SAVE_DEBOUNCE_MS);

      // Then
      expect(result).toBe('failed');
      expect(onFailed).toHaveBeenCalledTimes(1);
    });
  });

  it('다른 계정의 초안만 지우고 현재 계정의 초안은 남긴다', () => {
    // Given
    const { repository } = createRepository();
    repository.save('user-1', createSpokenVoiceNote());
    repository.save('user-2', createSpokenVoiceNote());

    // When
    repository.removeAllExceptOwner('user-1');

    // Then
    expect(repository.findAll('user-1')).toHaveLength(1);
    expect(repository.findAll('user-2')).toHaveLength(0);
  });

  it('초안이 아닌 다른 저장 값은 건드리지 않고 초안만 모두 지운다', () => {
    // Given
    const { storage, repository } = createRepository();
    storage.set('aido_draft_v1:user-1:memo', 'keep');
    repository.save('user-1', createSpokenVoiceNote());

    // When
    repository.removeAll();

    // Then
    expect(repository.findAll('user-1')).toEqual([]);
    expect(storage.get('aido_draft_v1:user-1:memo')).toBe('keep');
  });

  it('기기에 저장된 초안의 고친 카드를 그대로 읽고 있던 칸을 바꾸지 않고 다시 쓴다', () => {
    // Given
    const { storage, repository } = createRepository();
    const key = 'aido_voice_note_draft_v1:user-1:draft-1';
    storage.set(key, JSON.stringify(STORED_NOTE));

    // When
    const note = repository.find('user-1', 'draft-1');
    if (note != null) {
      repository.save('user-1', note);
    }

    // Then
    expect(note?.planDraft?.form.actions[0]).toMatchObject({
      title: '보고서 쓰기',
      startDate: '2026-11-10',
    });
    expect(JSON.parse(storage.get(key) ?? '')).toMatchObject(STORED_NOTE);
  });

  it.each(Object.entries(RELEASED_VOICE_NOTE_DRAFTS))(
    '1.15.1부터 1.19.0까지가 남긴 말로 메모 초안(%s)을 빠진 칸 없이 그대로 읽고 다시 써도 있던 칸이 그대로다',
    (_name, released) => {
      // Given
      const { storage, repository } = createRepository();
      const key = `aido_voice_note_draft_v1:user-1:${released.draftId}`;
      storage.set(key, JSON.stringify(released));

      // When
      const note = repository.find('user-1', released.draftId);
      if (note != null) {
        repository.save('user-1', note);
      }

      // Then
      expect(note).toMatchObject(released);
      expect(JSON.parse(storage.get(key) ?? '')).toMatchObject(released);
    },
  );

  it('바뀌기 전까지 같은 목록을 돌려주고 바뀌면 구독자에게 알린다', () => {
    // Given
    const { repository } = createRepository();
    const listener = jest.fn();
    repository.subscribe(listener);
    const before = repository.getSnapshot('user-1');

    // When
    const unchanged = repository.getSnapshot('user-1');
    repository.save('user-1', createSpokenVoiceNote());

    // Then
    expect(unchanged).toBe(before);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(repository.getSnapshot('user-1')).toHaveLength(1);
  });

  it('말이 끊이지 않아도 최대 대기 시간이 지나면 쓴다', () => {
    // Given
    const { repository } = createRepository();

    // When
    for (let elapsed = 0; elapsed < 6_000; elapsed += 500) {
      repository.scheduleSave('user-1', 'draft-1', () =>
        createSpokenVoiceNote({ durationMs: elapsed }),
      );
      jest.advanceTimersByTime(500);
    }

    // Then
    // 5초째에 한 번 쓰므로 그 직전(4.5초)에 넘긴 초안이 남는다
    expect(repository.find('user-1', 'draft-1')?.durationMs).toBe(4_500);
  });

  it('한 초안을 저장해도 다른 초안은 다시 해석하지 않는다', () => {
    // Given
    const { repository } = createRepository();
    repository.save('user-1', createSpokenVoiceNote({ draftId: 'draft-1' }));
    repository.save('user-1', createSpokenVoiceNote({ draftId: 'draft-2' }));
    const before = repository.getSnapshot('user-1');

    // When
    repository.save('user-1', createSpokenVoiceNote({ draftId: 'draft-1', durationMs: 1_000 }));
    const after = repository.getSnapshot('user-1');

    // Then
    expect(after).not.toBe(before);
    expect(after.find(({ draftId }) => draftId === 'draft-1')?.durationMs).toBe(1_000);
    expect(after.find(({ draftId }) => draftId === 'draft-2')).toBe(
      before.find(({ draftId }) => draftId === 'draft-2'),
    );
  });

  it('저장소에 아직 없는 초안의 대기 쓰기도 전체 삭제 뒤에 되살아나지 않는다', () => {
    // Given
    const { repository } = createRepository();
    repository.scheduleSave('user-1', 'draft-1', () => createSpokenVoiceNote());

    // When
    repository.removeAll();
    jest.advanceTimersByTime(10_000);

    // Then
    expect(repository.find('user-1', 'draft-1')).toBeNull();
  });

  it('다른 계정의 대기 쓰기는 소유자만 남길 때 함께 취소한다', () => {
    // Given
    const { repository } = createRepository();
    repository.scheduleSave('user-2', 'draft-1', () => createSpokenVoiceNote());

    // When
    repository.removeAllExceptOwner('user-1');
    jest.advanceTimersByTime(10_000);

    // Then
    expect(repository.find('user-2', 'draft-1')).toBeNull();
  });
});
