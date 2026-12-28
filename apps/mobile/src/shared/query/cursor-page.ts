interface ItemPage<TItem> {
  items: TItem[];
}

interface Pages<TPage> {
  pages: TPage[];
}

// TanStack getNextPageParam은 undefined로 마지막 쪽을 알린다
export function getNextCursor<TCursor>(page: { nextCursor: TCursor | null }): TCursor | undefined {
  return page.nextCursor ?? undefined;
}

export function selectPageItems<TItem>(data: {
  pages: ReadonlyArray<{ items: readonly TItem[] }>;
}): TItem[] {
  return data.pages.flatMap((page) => page.items);
}

/** 바뀐 항목이 없는 쪽과 데이터는 그대로 돌려 그 쪽을 그리는 행이 다시 그려지지 않는다 */
export function mapInfiniteItems<TItem, TPage extends ItemPage<TItem>, TData extends Pages<TPage>>(
  data: TData & Pages<TPage & ItemPage<TItem>>,
  transform: (item: TItem, pageIndex: number) => TItem,
): TData {
  const pages = data.pages.map((page, pageIndex) => {
    const items = page.items.map((item) => transform(item, pageIndex));
    const isUnchanged = items.every((item, index) => item === page.items[index]);
    return isUnchanged ? page : { ...page, items };
  });
  const isDataUnchanged = pages.every((page, index) => page === data.pages[index]);
  return isDataUnchanged ? data : { ...data, pages };
}
