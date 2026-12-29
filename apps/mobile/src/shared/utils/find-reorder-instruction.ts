import type { ReorderPosition } from '@aido/api/vocabulary';

export interface ReorderInstruction<TId> {
  movedId: TId;
  targetId: TId;
  position: ReorderPosition;
}

interface ReorderInstructionInput<TItem, TId> {
  reorderedItems: readonly TItem[];
  from: number;
  to: number;
  getItemId: (item: TItem) => TId;
}

function isListIndex(index: number, length: number) {
  return Number.isInteger(index) && 0 <= index && index < length;
}

export function findReorderInstruction<TItem, TId>({
  reorderedItems,
  from,
  to,
  getItemId,
}: ReorderInstructionInput<TItem, TId>): ReorderInstruction<TId> | null {
  const { length } = reorderedItems;
  if (from === to || !isListIndex(from, length) || !isListIndex(to, length)) {
    return null;
  }

  const movedItem = reorderedItems[to];
  const isFirst = to === 0;
  const targetItem = reorderedItems[isFirst ? 1 : to - 1];
  if (movedItem == null || targetItem == null) {
    return null;
  }

  return {
    movedId: getItemId(movedItem),
    targetId: getItemId(targetItem),
    position: isFirst ? 'before' : 'after',
  };
}
