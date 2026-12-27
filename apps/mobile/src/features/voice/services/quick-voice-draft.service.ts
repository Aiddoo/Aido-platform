import type { EnumerableSyncStorage, SyncStorage } from '@src/core/ports/sync-storage';
import type { Instant } from '@src/shared/date/instant';
import {
  readStoredValue,
  removeStoredValue,
  resolveStoredValueKey,
  writeStoredValue,
} from '@src/shared/storage/define-stored-value';
import { throttle } from 'es-toolkit';

import { QUICK_VOICE_DRAFT_SAVE_INTERVAL_MS } from '../constants/voice.constants';
import { type QuickVoiceDraft, QuickVoiceDraftPolicy } from '../domains/quick-voice-draft.model';
import type { DraftSaveResult } from '../repositories/voice-note-draft.repository';
import {
  isQuickVoiceDraftKey,
  quickVoiceDraftStoredValue,
} from '../schemas/quick-voice-draft-storage.schema';

interface QuickVoiceDraftServicePorts {
  /** 로그아웃 때 통째로 비우는 암호화 저장소 */
  storage: SyncStorage & Pick<EnumerableSyncStorage, 'keys'>;
  /** 암호화 저장소를 열었는지. 열지 못한 실행의 쓰기는 앱을 끄면 사라진다 */
  isStorageOpen: boolean;
  now: () => Instant;
}

/** 기기에 남기는 빠른 말하기 기록. 계정마다 하나이고, 앱을 꺼도 남았는지를 저장한 쪽에 알려 준다 */
export class QuickVoiceDraftService {
  readonly #storage: QuickVoiceDraftServicePorts['storage'];
  readonly #isStorageOpen: boolean;
  readonly #now: () => Instant;
  #passedSpokenAt: Instant | null = null;

  constructor({ storage, isStorageOpen, now }: QuickVoiceDraftServicePorts) {
    this.#storage = storage;
    this.#isStorageOpen = isStorageOpen;
    this.#now = now;
  }

  find = (accountId: string): QuickVoiceDraft | null =>
    readStoredValue(this.#storage, quickVoiceDraftStoredValue, accountId);

  save = (accountId: string, draft: QuickVoiceDraft): DraftSaveResult => {
    // 기다리던 옛 글자가 뒤늦게 이 기록의 키와 결과를 덮지 않게 한다
    this.#saveHeard.cancel();
    return this.#write(accountId, draft);
  };

  /** 조각 글자가 몰려도 정한 간격마다 한 번만 쓴다. 첫 글자는 바로 쓴다 */
  scheduleSave = (accountId: string, draft: QuickVoiceDraft): void => {
    this.#saveHeard(accountId, draft);
  };

  /** 기다리던 글자를 바로 쓰고 타이머를 남기지 않는다. 앱이 뒤로 가면 Android가 JS 타이머를 멈춘다 */
  flush = (): void => {
    this.#saveHeard.flush();
    this.#saveHeard.cancel();
  };

  remove = (accountId: string): void => {
    this.#saveHeard.cancel();
    removeStoredValue(this.#storage, quickVoiceDraftStoredValue, accountId);
  };

  /** 다시 열어 볼지 권할 앞의 말. 한 번 지나친 것은 앱을 켜 둔 동안 다시 권하지 않는다 */
  findOffer = (accountId: string): QuickVoiceDraft | null => {
    const draft = this.find(accountId);
    return draft != null &&
      draft.spokenAt !== this.#passedSpokenAt &&
      QuickVoiceDraftPolicy.getRecovery(draft, this.#now()) === 'offer'
      ? draft
      : null;
  };

  passOffer = (draft: QuickVoiceDraft): void => {
    this.#passedSpokenAt = draft.spokenAt;
  };

  removeExpired = (accountId: string): void => {
    const draft = this.find(accountId);
    if (draft != null && QuickVoiceDraftPolicy.getRecovery(draft, this.#now()) === 'discard') {
      this.remove(accountId);
    }
  };

  removeAllExceptOwner = (accountId: string): void => {
    const ownKey = resolveStoredValueKey(quickVoiceDraftStoredValue, accountId);
    const otherOwnerKeys = this.#storage
      .keys()
      .filter((key) => isQuickVoiceDraftKey(key) && key !== ownKey);
    for (const key of otherOwnerKeys) {
      this.#storage.remove(key);
    }
  };

  #write = (accountId: string, draft: QuickVoiceDraft): DraftSaveResult => {
    if (!writeStoredValue(this.#storage, quickVoiceDraftStoredValue, draft, accountId)) {
      return 'failed';
    }
    return this.#isStorageOpen ? 'saved' : 'memory-only';
  };

  readonly #saveHeard = throttle((accountId: string, draft: QuickVoiceDraft) => {
    this.#write(accountId, draft);
  }, QUICK_VOICE_DRAFT_SAVE_INTERVAL_MS);
}
