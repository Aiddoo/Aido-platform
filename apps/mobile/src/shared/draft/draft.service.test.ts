import { createSignOutEpoch } from '@src/core/session/sign-out-epoch';
import { DAY_MS } from '@src/shared/constants/time-units';
import { fromEpochMs } from '@src/shared/date/instant';
import { createMemorySyncStorage } from '@src/testing/core';
import { z } from 'zod';

import { createDraftKey } from './draft.model';
import { createDraftRepository } from './draft.repository';
import { DraftService } from './draft.service';

const contentSchema = z.object({ content: z.string() });
const NOW = Date.UTC(2026, 9, 23, 12);

function createDraftService(now: () => number = () => NOW) {
  const storage = createMemorySyncStorage();
  const signOutEpoch = createSignOutEpoch();
  return {
    storage,
    signOutEpoch,
    service: new DraftService(
      createDraftRepository(storage),
      () => fromEpochMs(now()),
      signOutEpoch.current,
    ),
  };
}

function createMemoDraftKey(ownerId: string, memoId: number) {
  return createDraftKey({ ownerId, scope: 'memo', target: [memoId], schema: contentSchema });
}

describe('DraftService', () => {
  it('저장한 초안을 같은 키로 복원하고 다른 사용자 키로는 보이지 않는다', () => {
    // Given
    const { service } = createDraftService();
    service.save(createMemoDraftKey('user-1', 7), { content: '메모 초안' });

    // When
    const own = service.restore(createMemoDraftKey('user-1', 7));
    const other = service.restore(createMemoDraftKey('user-2', 7));

    // Then
    expect(own).toEqual({
      status: 'restored',
      value: { content: '메모 초안' },
    });
    expect(other).toEqual({ status: 'empty' });
  });

  it('대상을 몰라도 한 사용자의 한 범위에 남은 초안을 나중에 쓴 것부터 모두 읽는다', () => {
    // Given
    let now = NOW;
    const { service } = createDraftService(() => now);
    const save = (ownerId: string, scope: string, target: number, content: string) => {
      now += 1_000;
      service.save(createDraftKey({ ownerId, scope, target: [target], schema: contentSchema }), {
        content,
      });
    };
    save('user-1', 'memo', 1, '먼저 쓴 글');
    save('user-1', 'memo', 2, '나중에 쓴 글');
    save('user-1', 'memo-plan', 1, '다른 범위');
    save('user-2', 'memo', 1, '다른 사용자');

    // When
    const drafts = service.restoreAll({
      ownerId: 'user-1',
      scope: 'memo',
      schema: contentSchema,
    });

    // Then
    expect(drafts).toEqual([{ content: '나중에 쓴 글' }, { content: '먼저 쓴 글' }]);
  });

  it('범위의 초안을 읽을 때 기한이 지났거나 모양이 다른 초안은 뺀다', () => {
    // Given
    let now = NOW;
    const { service, storage } = createDraftService(() => now);
    service.save(createMemoDraftKey('user-1', 1), { content: '지난 글' });
    now = NOW + 7 * DAY_MS;
    service.save(createMemoDraftKey('user-1', 2), { content: '남은 글' });
    storage.set('aido_draft_v1:user-1:memo:3', '{"value":{},"savedAt":1,"sourceUpdatedAt":null}');

    // When
    const drafts = service.restoreAll({
      ownerId: 'user-1',
      scope: 'memo',
      schema: contentSchema,
    });

    // Then
    expect(drafts).toEqual([{ content: '남은 글' }]);
  });

  it('서버 수정 시각을 함께 저장해 이후 원본이 바뀌면 초안을 버리게 한다', () => {
    // Given
    const { service } = createDraftService();
    const draftKey = createMemoDraftKey('user-1', 7);
    service.save(draftKey, { content: '수정 중' }, { sourceUpdatedAt: NOW - 10_000 });

    // When
    const result = service.restore(draftKey, { sourceUpdatedAt: NOW - 1000 });

    // Then
    expect(result).toEqual({
      status: 'discarded',
      reason: 'outdated',
    });
  });

  it('손상된 저장값은 빈 초안으로 읽는다', () => {
    // Given
    const { storage, service } = createDraftService();
    const draftKey = createMemoDraftKey('user-1', 7);
    storage.set(`aido_draft_v1:${draftKey.id}`, '{not json');

    // When
    const result = service.restore(draftKey);

    // Then
    expect(result).toEqual({ status: 'empty' });
  });

  it('만료되었거나 손상된 초안만 정리하고 나머지는 남긴다', () => {
    // Given
    let now = NOW - 7 * DAY_MS;
    const { storage, service } = createDraftService(() => now);
    const expiredKey = createMemoDraftKey('user-1', 1);
    const freshKey = createMemoDraftKey('user-1', 2);
    service.save(expiredKey, { content: '오래된 초안' });
    now = NOW;
    service.save(freshKey, { content: '최근 초안' });
    storage.set('aido_draft_v1:user-1:memo:3', 'broken');
    storage.set('unrelated', 'kept');

    // When
    service.removeExpired();

    // Then
    expect(storage.keys().sort()).toEqual([`aido_draft_v1:${freshKey.id}`, 'unrelated']);
  });

  it('모두 지우면 어느 사용자의 초안도 남지 않는다', () => {
    // Given
    const { service } = createDraftService();
    service.save(createMemoDraftKey('user-1', 1), { content: '하나' });
    service.save(createMemoDraftKey('user-2', 1), { content: '둘' });

    // When
    service.removeAll();

    // Then
    expect(service.restore(createMemoDraftKey('user-1', 1))).toEqual({ status: 'empty' });
    expect(service.restore(createMemoDraftKey('user-2', 1))).toEqual({ status: 'empty' });
  });

  it('현재 사용자 외 소유자의 초안만 지우고 현재 사용자의 초안은 남긴다', () => {
    // Given
    const { service } = createDraftService();
    service.save(createMemoDraftKey('user-1', 1), { content: '내 초안' });
    service.save(createMemoDraftKey('user-2', 1), { content: '이전 사용자 초안' });

    // When
    service.removeAllExceptOwner('user-1');

    // Then
    expect(service.restore(createMemoDraftKey('user-1', 1))).toEqual({
      status: 'restored',
      value: { content: '내 초안' },
    });
    expect(service.restore(createMemoDraftKey('user-2', 1))).toEqual({ status: 'empty' });
  });

  describe('createSessionSave', () => {
    it('편집을 시작한 세션이 로그아웃으로 끝난 뒤의 저장은 쓰지 않아 지운 초안을 되살리지 않는다', () => {
      // Given
      const { service, signOutEpoch } = createDraftService();
      const draftKey = createMemoDraftKey('user-1', 1);
      const saveInSession = service.createSessionSave(draftKey);
      saveInSession({ content: '로그아웃 전' });
      signOutEpoch.advance();
      service.removeAll();

      // When
      // 화면이 내려가며 대기 중인 저장을 내보낸다
      saveInSession({ content: '로그아웃 뒤 늦은 저장' });

      // Then
      expect(service.restore(draftKey)).toEqual({ status: 'empty' });
    });

    it('같은 세션 안에서는 그대로 저장한다', () => {
      // Given
      const { service } = createDraftService();
      const draftKey = createMemoDraftKey('user-1', 1);
      const saveInSession = service.createSessionSave(draftKey);

      // When
      saveInSession({ content: '쓰는 중' });

      // Then
      expect(service.restore(draftKey)).toEqual({
        status: 'restored',
        value: { content: '쓰는 중' },
      });
    });
  });
});
