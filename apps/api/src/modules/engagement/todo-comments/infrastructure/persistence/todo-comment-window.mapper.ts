import { clamp } from "es-toolkit";
import { match } from "ts-pattern";

import type { TodoConversationPageMode } from "../../domain/todo-comments.constants.js";

interface TodoCommentKeysetWindow<T> {
  items: T[];
  anchorIndex: number | null;
  previousItem: T | null;
  nextItem: T | null;
  hasPrevious: boolean;
  hasNext: boolean;
}

function windowAt<T>(rows: readonly T[], start: number, size: number): TodoCommentKeysetWindow<T> {
  const items = rows.slice(start, start + size);
  const previousItem = rows[start - 1] ?? null;
  const nextItem = rows[start + size] ?? null;
  return {
    items,
    anchorIndex: null,
    previousItem,
    nextItem,
    hasPrevious: items.length > 0 && previousItem != null,
    hasNext: items.length > 0 && nextItem != null,
  };
}

export function toTodoCommentKeysetWindow<T extends { readonly id: string }>(params: {
  readonly items: readonly T[];
  readonly mode: TodoConversationPageMode;
  readonly anchorId: string | undefined;
  readonly size: number;
}): TodoCommentKeysetWindow<T> {
  const { items, mode, anchorId, size } = params;
  const index = anchorId == null ? -1 : items.findIndex((item) => item.id === anchorId);
  const anchor = items[index] ?? null;
  // cursor에 담긴 인기 점수와 현재 점수가 다르면 기준 행이 정렬 결과의 중간에도 올 수 있다.
  const withoutAnchor = () => (index < 0 ? items : items.toSpliced(index, 1));

  return match(mode)
    .returnType<TodoCommentKeysetWindow<T>>()
    .with("INITIAL", () => windowAt(items, 0, size))
    .with("AFTER", () => {
      const page = windowAt(withoutAnchor(), 0, size);
      return { ...page, previousItem: anchor, hasPrevious: page.items.length > 0 };
    })
    .with("BEFORE", () => {
      const candidates = withoutAnchor();
      const page = windowAt(candidates, Math.max(0, candidates.length - size), size);
      return { ...page, nextItem: anchor, hasNext: page.items.length > 0 };
    })
    .with("FOCUS", () => {
      if (anchor == null) {
        return windowAt<T>([], 0, size);
      }
      // 기준 행을 가운데 두고, 양 끝에서는 남은 쪽으로 옮겨 채운다.
      const start = clamp(index - Math.floor(size / 2), 0, Math.max(0, items.length - size));
      return { ...windowAt(items, start, size), anchorIndex: index - start };
    })
    .exhaustive();
}
