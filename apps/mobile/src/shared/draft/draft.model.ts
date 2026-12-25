import { DAY_MS } from '@src/shared/constants/time-units';
import { z } from 'zod';

const DRAFT_TTL_MS = 7 * DAY_MS;

const DRAFT_KEY_SEPARATOR = ':';

const draftKeyIdSchema = z.string().brand<'DraftKeyId'>();

type DraftKeyId = z.infer<typeof draftKeyIdSchema>;

/** 초안 하나를 가리키는 키. `createDraftKey`로만 만들어 사용자 범위가 항상 포함된다. */
export interface DraftKey<TValue> {
  readonly id: DraftKeyId;
  readonly schema: z.ZodType<TValue>;
}

export interface CreateDraftKeyInput<TValue> {
  ownerId: string;
  scope: string;
  target: readonly (string | number)[];
  schema: z.ZodType<TValue>;
}

export function createDraftKey<TValue>({
  ownerId,
  scope,
  target,
  schema,
}: CreateDraftKeyInput<TValue>): DraftKey<TValue> {
  const id = [ownerId, scope, ...target]
    .map((segment) => encodeURIComponent(String(segment)))
    .join(DRAFT_KEY_SEPARATOR);

  return { id: draftKeyIdSchema.parse(id), schema };
}

/** `createDraftKey`가 각 구간을 URI 인코딩하므로 구분자는 구간 안에 나타나지 않는다. */
export function isDraftOwnedBy({ draftKeyId, ownerId }: { draftKeyId: string; ownerId: string }) {
  const [encodedOwnerId] = draftKeyId.split(DRAFT_KEY_SEPARATOR);

  return encodedOwnerId === encodeURIComponent(ownerId);
}

/** 그 사용자의 그 범위에서 만든 키인지. 대상(메모 번호 등)은 가리지 않는다 */
export function isDraftInScope({
  draftKeyId,
  ownerId,
  scope,
}: {
  draftKeyId: string;
  ownerId: string;
  scope: string;
}) {
  const [, encodedScope] = draftKeyId.split(DRAFT_KEY_SEPARATOR);

  return isDraftOwnedBy({ draftKeyId, ownerId }) && encodedScope === encodeURIComponent(scope);
}

export const draftEntrySchema = z.object({
  value: z.unknown(),
  savedAt: z.number(),
  sourceUpdatedAt: z.number().nullable(),
});

export type DraftEntry = z.infer<typeof draftEntrySchema>;

type DraftDiscardReason = 'expired' | 'outdated' | 'invalid';

export type DraftRestoreResult<TValue> =
  | { status: 'empty' }
  | { status: 'restored'; value: TValue }
  | { status: 'discarded'; reason: DraftDiscardReason };

export interface ResolveDraftRestoreInput<TValue> {
  schema: z.ZodType<TValue>;
  nowMs: number;
  /** 편집 대상의 서버 수정 시각. 새로 쓰는 글이면 null */
  sourceUpdatedAtMs: number | null;
}

export const DraftEntryPolicy = {
  isExpired(entry: DraftEntry, nowMs: number): boolean {
    return DRAFT_TTL_MS <= nowMs - entry.savedAt;
  },

  /** 초안을 쓰기 시작한 뒤 서버 원본이 바뀌었으면 초안은 낡은 원본 위에서 쓴 글이다 */
  isOutdated(entry: DraftEntry, sourceUpdatedAtMs: number | null): boolean {
    if (sourceUpdatedAtMs == null || entry.sourceUpdatedAt == null) {
      return false;
    }
    return entry.sourceUpdatedAt < sourceUpdatedAtMs;
  },

  resolveRestore<TValue>(
    entry: DraftEntry,
    { schema, nowMs, sourceUpdatedAtMs }: ResolveDraftRestoreInput<TValue>,
  ): DraftRestoreResult<TValue> {
    if (this.isExpired(entry, nowMs)) {
      return { status: 'discarded', reason: 'expired' };
    }
    if (this.isOutdated(entry, sourceUpdatedAtMs)) {
      return { status: 'discarded', reason: 'outdated' };
    }
    const parsed = schema.safeParse(entry.value);
    return parsed.success
      ? { status: 'restored', value: parsed.data }
      : { status: 'discarded', reason: 'invalid' };
  },
};
