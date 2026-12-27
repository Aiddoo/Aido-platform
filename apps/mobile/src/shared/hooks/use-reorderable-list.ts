import { useHaptics } from '@src/shared/di/shared-di-context';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  type ReorderableListDragEndEvent,
  type ReorderableListReorderEvent,
  reorderItems,
} from 'react-native-reorderable-list';
import { scheduleOnRN } from 'react-native-worklets';

import { findReorderInstruction, type ReorderInstruction } from '../utils/find-reorder-instruction';

/** 바로 켜면 Android에서 행 위 스와이프를 끌기가 가져가 스크롤이 멈춘다. `panGesture`는 gesture-handler 2 타입이라 3과 맞지 않아 `panActivateAfterLongPress`를 쓴다 */
const DRAG_ACTIVATION_DELAY_MS = 520;

interface ReorderedList<TItem, TId> {
  instruction: ReorderInstruction<TId>;
  items: TItem[];
}

interface UseReorderableListOptions<TItem, TId> {
  items: TItem[];
  /** 서버 값을 받은 시각. 저장하면서 캐시의 순서를 바로 바꾸는 목록은 비운다. `items`가 바뀌는 것으로 안다 */
  updatedAt?: number;
  isPending: boolean;
  /** 순서 저장이 실패한 오류. 새 오류가 오면 서버 값을 다시 받지 못해도 서버 순서로 돌아간다 */
  error?: unknown;
  getItemId: (item: TItem) => TId;
  /** 서버 응답 전의 임시 행. 하나라도 있으면 끌 수 없고, 그래도 끝난 끌기는 순서를 보내지 않고 서버 순서로 돌아간다 */
  isOptimistic?: (item: TItem) => boolean;
  onReorder: (reordered: ReorderedList<TItem, TId>) => void;
}

interface ShownList<TItem> {
  items: TItem[];
  serverValue: number | TItem[];
  error: unknown;
}

interface ReorderHold<TItem> extends ShownList<TItem> {
  isDragging: boolean;
}

/** 콜백이 worklet이라 햅틱을 호출부로 나누면 `scheduleOnRN`까지 옮겨야 해 여기서 낸다 */
export function useReorderableList<TItem, TId>({
  items,
  updatedAt,
  isPending,
  error = null,
  getItemId,
  isOptimistic = () => false,
  onReorder,
}: UseReorderableListOptions<TItem, TId>) {
  const haptics = useHaptics();
  const [hold, setHold] = useState<ReorderHold<TItem> | null>(null);
  const serverValue = updatedAt ?? items;
  // 다시 옮긴 직후에는 앞 실패의 오류가 아직 남아 있다. 집을 때 보던 오류와 다를 때만 이번 저장의 실패다
  const hasFailed = error != null && error !== hold?.error;
  const isWaitingForServerValue = !hasFailed && hold?.serverValue === serverValue;
  const isHolding = hold != null && (hold.isDragging || isPending || isWaitingForServerValue);
  // 순서만 붙잡는다. 저장하는 동안 체크하거나 고친 내용은 바로 보인다
  const latestById = new Map(items.map((item) => [getItemId(item), item]));
  const data = isHolding
    ? hold.items.map((item) => latestById.get(getItemId(item)) ?? item)
    : items;
  // 라이브러리 셀은 layout effect에서 콜백을 바꿔 끌기 시작이 한 렌더 전 목록을 쥔다. 임시 행이 서버 행으로 바뀐 뒤에도 임시 id를 보내지 않게 마지막으로 그린 목록을 읽는다
  const shownRef = useRef<ShownList<TItem>>({ items: data, serverValue, error });
  useLayoutEffect(() => {
    shownRef.current = { items: data, serverValue, error };
  });

  const handleDragStart = () => {
    setHold({ ...shownRef.current, isDragging: true });
    haptics.impact('medium');
  };

  const handleDragEnd = ({ from, to }: ReorderableListDragEndEvent) => {
    if (from === to) {
      setHold(null);
    }
  };

  const handleIndexChange = () => {
    haptics.selection();
  };

  const handleReorder = ({ from, to }: ReorderableListReorderEvent) => {
    const shown = shownRef.current;
    const reorderedItems = reorderItems(shown.items, from, to);
    const instruction = findReorderInstruction({ reorderedItems, from, to, getItemId });
    if (instruction == null || reorderedItems.some(isOptimistic)) {
      setHold(null);
      return;
    }

    setHold({ ...shown, items: reorderedItems, isDragging: false });
    onReorder({ instruction, items: reorderedItems });
  };

  return {
    data,
    panActivateAfterLongPress: DRAG_ACTIVATION_DELAY_MS,
    dragEnabled: !isPending && !data.some(isOptimistic),
    onReorder: handleReorder,
    onDragStart: () => {
      'worklet';
      scheduleOnRN(handleDragStart);
    },
    onIndexChange: () => {
      'worklet';
      scheduleOnRN(handleIndexChange);
    },
    onDragEnd: (event: ReorderableListDragEndEvent) => {
      'worklet';
      scheduleOnRN(handleDragEnd, event);
    },
  };
}
