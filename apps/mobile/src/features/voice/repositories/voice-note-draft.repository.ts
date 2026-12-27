import { createEventChannel } from '@src/core/events/event-channel';
import type { AppLogger } from '@src/core/ports/app-logger';
import type { EnumerableSyncStorage } from '@src/core/ports/sync-storage';
import { getErrorMessage } from '@src/shared/errors/to-error';
import { isNotNil } from 'es-toolkit';
// maxWait(계속 쓰는 중에도 이 시간 안에 한 번은 저장)는 메인 패키지 debounce에 없다
import { debounce } from 'es-toolkit/compat';

import { VOICE_LOG_EVENT } from '../constants/voice-log-events';
import {
  VOICE_NOTE_DRAFT_SAVE_DEBOUNCE_MS,
  VOICE_NOTE_DRAFT_SAVE_MAX_WAIT_MS,
} from '../constants/voice-note.constants';
import type { VoiceNote } from '../domains/voice-note.model';
import { voiceNoteDraftSchema } from '../schemas/voice-note-draft.schema';

const KEY_PREFIX = 'aido_voice_note_draft_v1:';
const KEY_SEPARATOR = ':';

/** 앱을 꺼도 남으면 `saved`, 암호화 저장소를 열지 못한 실행이라 이번 실행 동안만 남으면 `memory-only`다 */
export type DraftSaveResult = 'saved' | 'memory-only' | 'failed';

export interface VoiceNoteDraftRepository {
  /** 암호화 저장소를 열었는지. 열지 못한 실행의 초안은 이번 실행 것뿐이고 쓴 것도 앱을 끄면 사라진다 */
  readonly isStorageOpen: boolean;
  subscribe(listener: () => void): () => void;
  /** 내 초안 전체. 바뀌기 전까지 같은 배열을 돌려준다 */
  getSnapshot(accountId: string): readonly VoiceNote[];
  find(accountId: string, draftId: string): VoiceNote | null;
  /** 오래된 순서가 아니라 저장소 순서다. 정렬은 쓰는 쪽이 정한다 */
  findAll(accountId: string): VoiceNote[];
  /** 저장돼 있지만 지금 앱이 읽지 못하는 초안. 지우지 않고 두어 그 녹음 파일의 주인으로 센다 */
  findUnreadableDraftIds(accountId: string): string[];
  save(accountId: string, note: VoiceNote): DraftSaveResult;
  /** 잦은 변화를 모아 쓴다. 쓰지 못하면 `onFailed`를 부른다 */
  scheduleSave(accountId: string, note: VoiceNote, onFailed?: () => void): void;
  flush(accountId: string, draftId: string): void;
  remove(accountId: string, draftId: string): void;
  removeAllExceptOwner(accountId: string): void;
  removeAll(): void;
}

interface Dependencies {
  storage: EnumerableSyncStorage;
  isStorageOpen: boolean;
  logger: Pick<AppLogger, 'warn'>;
}

interface PendingSave {
  note: VoiceNote;
  onFailed: (() => void) | undefined;
  run: ReturnType<typeof debounce<() => void>>;
}

function createOwnerPrefix(accountId: string) {
  return `${KEY_PREFIX}${encodeURIComponent(accountId)}${KEY_SEPARATOR}`;
}
function createVoiceNoteDraftKey(accountId: string, draftId: string) {
  return `${createOwnerPrefix(accountId)}${encodeURIComponent(draftId)}`;
}

export function createVoiceNoteDraftRepository({
  storage,
  isStorageOpen,
  logger,
}: Dependencies): VoiceNoteDraftRepository {
  /** 읽지 못한다고 이미 알린 초안. 목록과 상세가 읽을 때마다 같은 경고를 되풀이하지 않는다. 지우면 함께 뺀다 */
  const reportedUnreadableKeys = new Set<string>();
  const pendingSaves = new Map<string, PendingSave>();
  const changed = createEventChannel('voice-note-draft');
  let snapshot: { accountId: string; notes: readonly VoiceNote[] } | null = null;

  const invalidateSnapshot = () => {
    snapshot = null;
    changed.emit();
  };

  /** 쓴 초안 한 건만 스냅샷에서 바꾼다. 녹음 중 저장마다 다른 초안까지 다시 해석하지 않는다 */
  const replaceInSnapshot = (accountId: string, note: VoiceNote) => {
    if (snapshot?.accountId !== accountId) {
      return;
    }
    const hasNote = snapshot.notes.some(({ draftId }) => draftId === note.draftId);
    snapshot = {
      accountId,
      notes: hasNote
        ? snapshot.notes.map((current) => (current.draftId === note.draftId ? note : current))
        : [...snapshot.notes, note],
    };
  };

  const warnUnreadable = (key: string, reason: { reason: string; error?: string }) => {
    if (!reportedUnreadableKeys.has(key)) {
      reportedUnreadableKeys.add(key);
      logger.warn(VOICE_LOG_EVENT.DRAFT_RESTORE_FAILED, reason);
    }
  };

  /** 읽지 못한 초안도 지우지 않는다. 이 버전이 모르는 모양일 뿐 사용자의 말이 들어 있다 */
  const read = (key: string): VoiceNote | null => {
    const raw = storage.get(key);
    if (raw == null) {
      return null;
    }

    try {
      const parsed = voiceNoteDraftSchema.safeDecode(JSON.parse(raw));
      if (parsed.success) {
        return parsed.data;
      }
      warnUnreadable(key, { reason: 'schema-mismatch' });
    } catch (error) {
      warnUnreadable(key, { reason: 'invalid-json', error: getErrorMessage(error) });
    }
    return null;
  };

  const removeKey = (key: string) => {
    storage.remove(key);
    reportedUnreadableKeys.delete(key);
  };

  const write = (accountId: string, note: VoiceNote): DraftSaveResult => {
    try {
      storage.set(
        createVoiceNoteDraftKey(accountId, note.draftId),
        JSON.stringify(voiceNoteDraftSchema.encode(note)),
      );
      replaceInSnapshot(accountId, note);
      changed.emit();
      return isStorageOpen ? 'saved' : 'memory-only';
    } catch (error) {
      logger.warn(VOICE_LOG_EVENT.DRAFT_SAVE_FAILED, { error: getErrorMessage(error) });
      return 'failed';
    }
  };

  const cancelPending = (key: string) => {
    pendingSaves.get(key)?.run.cancel();
    pendingSaves.delete(key);
  };

  /** 아직 저장소에 없는 초안의 대기 쓰기도 취소해야 지운 뒤 되살아나지 않는다 */
  const cancelPendingWhere = (matches: (key: string) => boolean) => {
    for (const key of [...pendingSaves.keys()].filter(matches)) {
      cancelPending(key);
    }
  };

  const findKeys = (matches: (key: string) => boolean) =>
    storage.keys().filter((key) => key.startsWith(KEY_PREFIX) && matches(key));

  const findOwnedKeys = (accountId: string) =>
    findKeys((key) => key.startsWith(createOwnerPrefix(accountId)));

  const findAllOwned = (accountId: string) => findOwnedKeys(accountId).map(read).filter(isNotNil);

  return {
    isStorageOpen,

    subscribe: (listener) => changed.subscribe(listener),

    getSnapshot: (accountId) => {
      if (snapshot?.accountId !== accountId) {
        snapshot = { accountId, notes: findAllOwned(accountId) };
      }
      return snapshot.notes;
    },

    find: (accountId, draftId) => read(createVoiceNoteDraftKey(accountId, draftId)),

    findAll: findAllOwned,

    findUnreadableDraftIds: (accountId) =>
      findOwnedKeys(accountId)
        .filter((key) => read(key) == null)
        .map((key) => decodeURIComponent(key.slice(createOwnerPrefix(accountId).length))),

    save: (accountId, note) => {
      cancelPending(createVoiceNoteDraftKey(accountId, note.draftId));
      return write(accountId, note);
    },

    scheduleSave: (accountId, note, onFailed) => {
      const key = createVoiceNoteDraftKey(accountId, note.draftId);
      const pending = pendingSaves.get(key);
      if (pending != null) {
        pending.note = note;
        pending.onFailed = onFailed;
        pending.run();
        return;
      }

      const created: PendingSave = {
        note,
        onFailed,
        run: debounce(
          () => {
            pendingSaves.delete(key);
            if (write(accountId, created.note) === 'failed') {
              created.onFailed?.();
            }
          },
          VOICE_NOTE_DRAFT_SAVE_DEBOUNCE_MS,
          { maxWait: VOICE_NOTE_DRAFT_SAVE_MAX_WAIT_MS },
        ),
      };
      pendingSaves.set(key, created);
      created.run();
    },

    flush: (accountId, draftId) => {
      pendingSaves.get(createVoiceNoteDraftKey(accountId, draftId))?.run.flush();
    },

    remove: (accountId, draftId) => {
      const key = createVoiceNoteDraftKey(accountId, draftId);
      cancelPending(key);
      removeKey(key);
      invalidateSnapshot();
    },

    removeAllExceptOwner: (accountId) => {
      const ownerPrefix = createOwnerPrefix(accountId);
      const isOtherOwner = (candidate: string) => !candidate.startsWith(ownerPrefix);
      cancelPendingWhere(isOtherOwner);
      for (const key of findKeys(isOtherOwner)) {
        removeKey(key);
      }
      invalidateSnapshot();
    },

    removeAll: () => {
      cancelPendingWhere(() => true);
      for (const key of findKeys(() => true)) {
        removeKey(key);
      }
      invalidateSnapshot();
    },
  };
}
