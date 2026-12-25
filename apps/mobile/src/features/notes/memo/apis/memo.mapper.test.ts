import { type MemoListResponse, memoListResponseSchema } from '@aido/api/contracts/memo/v1';
import { createTestQueryClient } from '@src/testing/core';

import { MEMO_QUERY_KEYS } from '../queries/memo-query-keys';
import { toMemoPage } from './memo.mapper';

describe('toMemoPage', () => {
  it('날짜를 변환하고 다음 페이지 커서를 화면 모델로 분리한다', () => {
    // Given
    const dto = memoListResponseSchema.parse({
      items: [
        {
          id: 12,
          userId: 'clz7x5p8k0010qz0z8z8z8z8z',
          content: '장보기',
          isPinned: false,
          sortOrder: 0,
          createdAt: '2026-10-03T00:00:00Z',
          updatedAt: '2026-10-03T01:00:00Z',
        },
      ],
      pagination: { nextCursor: 12, hasNext: true, size: 20 },
    });
    // When
    const result = toMemoPage(dto);
    // Then
    expect(result.nextCursor).toBe(12);
    expect(result.items[0]?.createdAt).toBe('2026-10-03T00:00:00Z');
    expect(result.items[0]).not.toHaveProperty('userId');
  });

  it('빈 마지막 페이지는 추가 조회를 유발하는 커서를 만들지 않는다', () => {
    // Given
    const dto = memoListResponseSchema.parse({
      items: [],
      pagination: { nextCursor: 12, hasNext: false, size: 20 },
    });
    // When
    const result = toMemoPage(dto);
    // Then
    expect(result).toEqual({ items: [], nextCursor: null });
  });

  describe('재조회의 구조 공유', () => {
    it('서버 값이 같으면 재조회해도 메모 항목의 참조가 그대로라 행이 다시 그려지지 않는다', async () => {
      // Given
      const client = createTestQueryClient();
      const queryKey = MEMO_QUERY_KEYS.list();
      const fetchPage = async () => {
        await client.query({
          queryKey,
          queryFn: () => ({
            pages: [toMemoPage(createMemoListResponse())],
            pageParams: [undefined],
          }),
          staleTime: 0,
        });
        return client.getQueryData(queryKey);
      };
      const first = await fetchPage();

      // When
      const second = await fetchPage();

      // Then
      const keptCount =
        second?.pages[0]?.items.filter((item, index) => item === first?.pages[0]?.items[index])
          .length ?? 0;
      expect(keptCount).toBe(MEMO_COUNT);
    });
  });
});

const MEMO_COUNT = 18;

function createMemoListResponse(): MemoListResponse {
  return {
    items: Array.from({ length: MEMO_COUNT }, (_, index) => ({
      id: index + 1,
      userId: 'clz7x5p8k0001qz0z8z8z8z8z',
      content: `메모 ${index + 1}`,
      isPinned: false,
      sortOrder: index,
      createdAt: '2026-10-02T00:00:00.000Z',
      updatedAt: '2026-10-02T00:00:00.000Z',
    })),
    pagination: { hasNext: false, nextCursor: null, size: MEMO_COUNT },
  };
}
