import { createTodoImportSelection } from '../__tests__/todo-import.fixtures';
import {
  createTodoImportSession,
  TodoImportSessionPolicy,
  todoImportSessionSchema,
} from './todo-import-session.model';

const NEW_SESSION = createTodoImportSession({
  idempotencyKey: 'key',
  selection: createTodoImportSelection(),
  hasAdjustedRange: false,
});

describe('todoImportSessionSchema', () => {
  it('묶음 수를 함께 저장하던 버전(1.19.0까지)의 값도 읽어 끊긴 묶음부터 이어 보낸다', () => {
    // Given
    const stored: unknown = JSON.parse(
      `{"idempotencyKey":"key","importId":"import","selection":{"startDate":"2026-11-24","endDate":"2026-12-23","timeMode":"TIME","visibility":"PRIVATE","targets":[{"targetKey":"new-0","kind":"NEW_CATEGORY","name":"개인","color":"#FF6B43"},{"targetKey":"category-3","kind":"EXISTING_CATEGORY","categoryId":3}],"collections":[{"collectionKey":"a","targetKey":"new-0","expectedItemCount":2}]},"fingerprint":"250:abc","nextChunkIndex":2,"chunkCount":3,"hasAdjustedRange":false}`,
    );

    // When
    const session = todoImportSessionSchema.parse(stored);

    // Then
    expect(session).toEqual({
      idempotencyKey: 'key',
      importId: 'import',
      selection: {
        startDate: '2026-11-24',
        endDate: '2026-12-23',
        timeMode: 'TIME',
        visibility: 'PRIVATE',
        targets: [
          { targetKey: 'new-0', kind: 'NEW_CATEGORY', name: '개인', color: '#FF6B43' },
          { targetKey: 'category-3', kind: 'EXISTING_CATEGORY', categoryId: 3 },
        ],
        collections: [{ collectionKey: 'a', targetKey: 'new-0', expectedItemCount: 2 }],
      },
      fingerprint: '250:abc',
      nextChunkIndex: 2,
      hasAdjustedRange: false,
    });
  });
});

describe('TodoImportSessionPolicy', () => {
  describe('withFingerprint', () => {
    it.each([
      ['다시 읽은 일정이 같으면 끊긴 묶음부터 보낸다', '250:abc', 2],
      ['다시 읽은 일정이 달라졌으면 처음부터 보낸다', '251:def', 0],
    ])('%s', (_case, fingerprint, expected) => {
      // Given
      const session = { ...NEW_SESSION, fingerprint: '250:abc', nextChunkIndex: 2 };

      // When
      const next = TodoImportSessionPolicy.withFingerprint(session, fingerprint);

      // Then
      expect(next.nextChunkIndex).toBe(expected);
    });
  });

  describe('hasFingerprintChanged', () => {
    it.each([
      ['일정을 처음 읽은 것은 바뀐 것이 아니다', null, false],
      ['지난번과 같으면 바뀌지 않았다', '250:abc', false],
      ['지난번과 다르면 바뀌었다', '251:def', true],
    ])('%s', (_case, fingerprint, expected) => {
      // Given
      const session = { ...NEW_SESSION, fingerprint };

      // When
      const hasChanged = TodoImportSessionPolicy.hasFingerprintChanged(session, '250:abc');

      // Then
      expect(hasChanged).toBe(expected);
    });
  });
});
