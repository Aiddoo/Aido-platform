import { type Instant, toEpochMs } from '@src/shared/date/instant';
import { orderBy, sumBy } from 'es-toolkit';

import { VoiceNotePolicy, type VoiceNote } from '../domains/voice-note.model';
import type { VoiceNoteDraftRepository } from '../repositories/voice-note-draft.repository';
import type { VoiceRecordingRepository } from '../repositories/voice-recording.repository';

export interface VoiceNoteRecordingUsage {
  /** 아래 메모들의 녹음 크기 합. 메모에 속하지 않은 파일은 사용자가 볼 수도 지울 수도 없어 넣지 않는다 */
  totalBytes: number;
  notes: { note: VoiceNote; bytes: number }[];
}

interface VoiceNoteStorageServicePorts {
  drafts: VoiceNoteDraftRepository;
  recordings: VoiceRecordingRepository;
  now: () => Instant;
  /** 암호화 초안 저장소를 열었는지. 열지 못한 실행의 초안은 이번 실행 것뿐이라 기기 녹음의 주인을 모른다 */
  isDraftStorageOpen: boolean;
}

/** 기기에 저장하는 말로 메모하기 초안과 녹음 파일(서버로 보내지 않는다). 초안을 지우면 녹음도 지우고 사용자 범위를 지킨다 */
export class VoiceNoteStorageService {
  readonly #drafts: VoiceNoteDraftRepository;
  readonly #recordings: VoiceRecordingRepository;
  readonly #now: () => Instant;
  readonly #isDraftStorageOpen: boolean;
  /** 재생하거나 이어 녹음하는 중인 초안과 쥔 화면 수. 화면이 내려가면 지워 쌓이지 않는다 */
  readonly #heldDrafts = new Map<string, number>();

  constructor({ drafts, recordings, now, isDraftStorageOpen }: VoiceNoteStorageServicePorts) {
    this.#drafts = drafts;
    this.#recordings = recordings;
    this.#now = now;
    this.#isDraftStorageOpen = isDraftStorageOpen;
  }

  /** 아직 쓰지 않은 대기 쓰기도 함께 취소해 지운 초안이 되살아나지 않게 한다 */
  discard = (accountId: string, draftId: string): void => {
    const note = this.#drafts.find(accountId, draftId);
    if (note != null) {
      this.#removeFiles(accountId, note);
    }
    this.#drafts.remove(accountId, draftId);
  };

  getRecordingUsage = (accountId: string): VoiceNoteRecordingUsage => {
    const sizes = this.#recordings.getFileSizes(accountId);
    const notes = this.#drafts
      .findAll(accountId)
      .filter((note) => VoiceNotePolicy.canPlayRecording(note))
      .map((note) => ({ note, bytes: VoiceNotePolicy.getRecordingSizeBytes(note, sizes) }));

    return {
      totalBytes: sumBy(notes, ({ bytes }) => bytes),
      notes: orderBy(notes, [({ note }) => toEpochMs(note.createdAt)], ['desc']),
    };
  };

  removeRecordings = (accountId: string, draftId: string): void => {
    const note = this.#drafts.find(accountId, draftId);
    if (note == null) {
      return;
    }
    this.#removeFiles(accountId, note);
    this.#drafts.save(accountId, VoiceNotePolicy.withoutRecordings(note));
  };

  /** 초안 저장소를 열지 못한 실행은 폴더를 비우지 않고 보이는 메모의 녹음만 지운다 */
  removeAllRecordings = (accountId: string): void => {
    const notes = this.#drafts.findAll(accountId).filter((note) => note.recordings.length > 0);
    if (this.#isDraftStorageOpen) {
      this.#recordings.removeOwned(accountId);
    } else {
      for (const note of notes) {
        this.#removeFiles(accountId, note);
      }
    }
    for (const note of notes) {
      this.#drafts.save(accountId, VoiceNotePolicy.withoutRecordings(note));
    }
  };

  /** 쓰는 동안 기한이 지난 소리를 지우지 않게 쥔다. 놓는 함수를 돌려준다 */
  holdRecordings = (draftId: string): (() => void) => {
    this.#heldDrafts.set(draftId, (this.#heldDrafts.get(draftId) ?? 0) + 1);

    return () => {
      const holderCount = (this.#heldDrafts.get(draftId) ?? 0) - 1;
      if (holderCount > 0) {
        this.#heldDrafts.set(draftId, holderCount);
      } else {
        this.#heldDrafts.delete(draftId);
      }
    };
  };

  /** 기한이 지난 소리만 지운다. 글자와 요약, 할 일, 보낸 요청의 키는 그대로다. 쓰는 중인 소리는 다음에 지운다 */
  removeExpiredRecordings = (accountId: string): void => {
    const now = this.#now();
    const expired = this.#drafts
      .findAll(accountId)
      .filter(
        (note) =>
          VoiceNotePolicy.isRecordingExpired(note, now) && !this.#heldDrafts.has(note.draftId),
      );
    for (const note of expired) {
      this.#removeFiles(accountId, note);
      if (VoiceNotePolicy.hasText(note)) {
        this.#drafts.save(accountId, VoiceNotePolicy.withoutRecordings(note));
      } else {
        // 소리만 있던 노트는 소리를 지우면 남는 것이 없다
        this.#drafts.remove(accountId, note.draftId);
      }
    }

    // 읽지 못한 것은 빈 것이 아니다. 초안을 다 읽은 실행에서만 어느 초안도 가리키지 않는 녹음을 지운다
    if (!this.#isDraftStorageOpen) {
      return;
    }
    // 건너뛴 노트의 소리도 지키도록 지운 뒤의 목록을 다시 읽는다
    const referencedFileNames = new Set(
      this.#drafts
        .findAll(accountId)
        .flatMap((note) => note.recordings.map((recording) => recording.fileName)),
    );
    this.#recordings.removeExpired(accountId, {
      now,
      referencedFileNames,
      unreadableDraftIds: this.#drafts.findUnreadableDraftIds(accountId),
    });
  };

  removeAllExceptOwner = (accountId: string): void => {
    this.#drafts.removeAllExceptOwner(accountId);
    this.#recordings.removeAllExceptOwner(accountId);
  };

  removeAll = (): void => {
    this.#drafts.removeAll();
    this.#recordings.removeAll();
  };

  #removeFiles = (accountId: string, note: VoiceNote): void => {
    for (const { fileName } of note.recordings) {
      this.#recordings.remove(accountId, fileName);
    }
  };
}
