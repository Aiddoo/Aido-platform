import { type Instant, toEpochMs } from '@src/shared/date/instant';
import { compact, orderBy } from 'es-toolkit';
import type { z } from 'zod';

import {
  DraftEntryPolicy,
  type DraftKey,
  type DraftRestoreResult,
  isDraftInScope,
  isDraftOwnedBy,
} from './draft.model';
import type { DraftRepository } from './draft.repository';

type ReadSignOutEpoch = () => number;

interface DraftScope<TValue> {
  ownerId: string;
  scope: string;
  schema: z.ZodType<TValue>;
}

interface DraftSourceOptions {
  /** 편집 대상의 서버 수정 시각(epoch ms) */
  sourceUpdatedAt?: number | undefined;
}

export class DraftService {
  readonly #repository: DraftRepository;
  readonly #now: () => Instant;
  readonly #readSignOutEpoch: ReadSignOutEpoch;

  constructor(repository: DraftRepository, now: () => Instant, readSignOutEpoch: ReadSignOutEpoch) {
    this.#repository = repository;
    this.#now = now;
    this.#readSignOutEpoch = readSignOutEpoch;
  }

  restore = <TValue>(
    draftKey: DraftKey<TValue>,
    { sourceUpdatedAt }: DraftSourceOptions = {},
  ): DraftRestoreResult<TValue> => {
    const entry = this.#repository.find(draftKey.id);
    if (entry == null) {
      return { status: 'empty' };
    }

    return DraftEntryPolicy.resolveRestore(entry, {
      schema: draftKey.schema,
      nowMs: this.#nowMs(),
      sourceUpdatedAtMs: sourceUpdatedAt ?? null,
    });
  };

  /** 어떤 대상의 초안이 남았는지 모를 때 그 범위의 초안을 모두 읽는다. 가장 나중에 쓴 것이 앞이다 */
  restoreAll = <TValue>({ ownerId, scope, schema }: DraftScope<TValue>): TValue[] => {
    const nowMs = this.#nowMs();
    const entries = compact(
      this.#repository
        .findAllIds()
        .filter((id) => isDraftInScope({ draftKeyId: id, ownerId, scope }))
        .map((id) => this.#repository.find(id)),
    );

    return orderBy(entries, ['savedAt'], ['desc']).flatMap((entry) => {
      const result = DraftEntryPolicy.resolveRestore(entry, {
        schema,
        nowMs,
        sourceUpdatedAtMs: null,
      });
      return result.status === 'restored' ? [result.value] : [];
    });
  };

  save = <TValue>(
    draftKey: DraftKey<TValue>,
    value: TValue,
    { sourceUpdatedAt }: DraftSourceOptions = {},
  ): void => {
    this.#repository.save(draftKey.id, {
      value,
      savedAt: this.#nowMs(),
      sourceUpdatedAt: sourceUpdatedAt ?? null,
    });
  };

  /** 로그아웃·탈퇴로 세대가 오른 뒤에는 쓰지 않아 내려가는 화면의 저장이 지운 초안을 되살리지 않는다 */
  createSessionSave = <TValue>(draftKey: DraftKey<TValue>) => {
    const startedEpoch = this.#readSignOutEpoch();

    return (value: TValue, options?: DraftSourceOptions): void => {
      if (this.#readSignOutEpoch() !== startedEpoch) {
        return;
      }
      this.save(draftKey, value, options);
    };
  };

  remove = <TValue>(draftKey: DraftKey<TValue>): void => {
    this.#repository.remove(draftKey.id);
  };

  removeExpired = (): void => {
    const nowMs = this.#nowMs();

    for (const id of this.#repository.findAllIds()) {
      const entry = this.#repository.find(id);
      if (entry == null || DraftEntryPolicy.isExpired(entry, nowMs)) {
        this.#repository.remove(id);
      }
    }
  };

  removeAllExceptOwner = (ownerId: string): void => {
    for (const id of this.#repository.findAllIds()) {
      if (!isDraftOwnedBy({ draftKeyId: id, ownerId })) {
        this.#repository.remove(id);
      }
    }
  };

  removeAll = (): void => {
    this.#repository.removeAll();
  };

  // 저장 형식(savedAt·만료 비교)은 epoch ms 그대로다
  #nowMs = (): number => toEpochMs(this.#now());
}
