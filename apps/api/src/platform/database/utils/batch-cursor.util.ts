/** 전체 결과를 메모리에 올리지 않고 `id > lastId`로 쪽마다 읽는다 */
export async function forEachBatch<T extends { id: string }>(options: {
  fetchPage: (cursor: string | undefined, take: number) => PromiseLike<T[]>;
  batchSize: number;
  onBatch: (batch: T[]) => Promise<void>;
}): Promise<void> {
  let cursor: string | undefined;
  for (;;) {
    const page = await options.fetchPage(cursor, options.batchSize);
    if (page.length === 0) {
      break;
    }
    await options.onBatch(page);
    if (page.length < options.batchSize) {
      break;
    }
    const lastItem = page.at(-1);
    if (!lastItem) {
      break;
    }
    cursor = lastItem.id;
  }
}
