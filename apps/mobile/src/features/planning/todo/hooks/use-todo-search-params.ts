import type { TodoSearchSort } from '@aido/api/vocabulary';
import { useRouteParams } from '@src/shared/hooks/use-route-params';

import { todoSearchParamsSchema } from '../schemas/todo-search-params.schema';

export function useTodoSearchSort() {
  const [{ sort }, setParams] = useRouteParams(todoSearchParamsSchema);
  const setSort = (next: TodoSearchSort) => setParams({ sort: next });

  return [sort, setSort] as const;
}
