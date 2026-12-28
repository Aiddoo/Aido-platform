import { createTestQueryClient } from '@src/testing/core';

import { patchQueriesData, patchQueryData } from './patch-queries-data';

describe('캐시 일부 변경', () => {
  it('같은 조회 묶음에서 각 항목의 마지막 수신 시각과 재조회 필요 여부를 유지한다', async () => {
    // Given
    const client = createTestQueryClient();
    const first = ['todos', 1] as const;
    const second = ['todos', 2] as const;
    client.setQueryData(first, 1, { updatedAt: 100 });
    client.setQueryData(second, 4, { updatedAt: 200 });
    await client.invalidateQueries({ queryKey: first, refetchType: 'none' });

    // When
    patchQueriesData<number>(client, { queryKey: ['todos'] }, (old) => (old ?? 0) + 1);

    // Then
    expect(client.getQueryState(first)).toMatchObject({
      data: 2,
      dataUpdatedAt: 100,
      isInvalidated: true,
    });
    expect(client.getQueryState(second)).toMatchObject({
      data: 5,
      dataUpdatedAt: 200,
      isInvalidated: false,
    });
  });

  it('제거된 검색 페이지를 뒤늦은 응답으로 되살리지 않는다', () => {
    // Given
    const client = createTestQueryClient();
    const key = ['todos', 'search', '운동'] as const;
    client.setQueryData(key, 1);
    client.removeQueries({ queryKey: key });

    // When
    patchQueryData(client, key, 2);

    // Then
    expect(client.getQueryState(key)).toBeUndefined();
  });
});
