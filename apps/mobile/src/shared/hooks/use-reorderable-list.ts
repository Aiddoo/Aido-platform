import { useHaptics } from '@src/shared/di/shared-di-context';
import { noop } from 'es-toolkit';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import {
  type ReorderableListDragEndEvent,
  type ReorderableListReorderEvent,
  reorderItems,
} from 'react-native-reorderable-list';
import { scheduleOnRN } from 'react-native-worklets';

import { createTimerSlots } from '../utils/create-timer-slots';
import { findReorderInstruction, type ReorderInstruction } from '../utils/find-reorder-instruction';

/**
 * 줄을 이만큼 누르면 집는다. 끌 줄의 `delayLongPress`에 준다. 목록의 끌기가 먼저 켜지면 줄의 누름이 취소돼
 * 집히지 않으므로 `DRAG_ACTIVATION_DELAY_MS`보다 넉넉히 짧아야 한다
 */
export const DRAG_PRESS_DELAY_MS = 370;
/** 바로 켜면 Android에서 행 위 스와이프를 끌기가 가져가 스크롤이 멈춘다. `panGesture`는 gesture-handler 2 타입이라 3과 맞지 않아 `panActivateAfterLongPress`를 쓴다 */
const DRAG_ACTIVATION_DELAY_MS = 520;
/** 라이브러리가 놓은 행을 제자리로 보내는 시간(`animationDuration` 기본값). 그동안은 아직 들려 있다 */
const DROP_ANIMATION_MS = 200;

/** 집은 줄은 비치거나 커지지 않고 `LiftedRow`의 면과 그림자로 뜬다. 커지면 목록 가장자리에서 잘린다. 렌더마다 새로 만들면 목록이 줄을 모두 다시 그려 밖에 둔다 */
const LIFTED_ROW_ANIMATIONS = { opacity: 1, transform: [] };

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
  /** 행이 들리면 true, 제자리에 내려앉거나 목록이 사라지면 false */
  onHeldChange?: (isHeld: boolean) => void;
}

/** 한 칸 위나 한 칸 아래 */
export type MoveOffset = -1 | 1;

/** 옮긴 뒤의 자리. 맨 위가 1번째다 */
export interface MovedPosition {
  position: number;
  itemCount: number;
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
  onHeldChange = noop,
}: UseReorderableListOptions<TItem, TId>) {
  const haptics = useHaptics();
  const heldReport = useHeldReport(onHeldChange);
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
    heldReport.report(true);
    haptics.impact('medium');
  };

  const handleDragEnd = ({ from, to }: ReorderableListDragEndEvent) => {
    if (from === to) {
      setHold(null);
      heldReport.report(false);
      return;
    }
    heldReport.reportDropped();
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

  /** 끌 수 없는 사람이 스크린리더 동작으로 한 칸씩 옮긴다. 끝이거나 저장·끌기 중이면 그대로 두고 null이다 */
  const moveItem = (id: TId, offset: MoveOffset): MovedPosition | null => {
    const { items: shownItems } = shownRef.current;
    const from = shownItems.findIndex((item) => getItemId(item) === id);
    const to = from + offset;
    const isInsideList = 0 <= to && to < shownItems.length;
    const isLocked = isPending || hold?.isDragging === true || shownItems.some(isOptimistic);
    if (from === -1 || !isInsideList || isLocked) {
      return null;
    }
    handleReorder({ from, to });
    return { position: to + 1, itemCount: shownItems.length };
  };

  return {
    data,
    panActivateAfterLongPress: DRAG_ACTIVATION_DELAY_MS,
    shouldUpdateActiveItem: true,
    cellAnimations: LIFTED_ROW_ANIMATIONS,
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
    /** 끌기, 저장, 서버 값 기다리기를 모두 포함한다 */
    isHolding,
    moveItem,
  };
}

/** 들린 행이 있는지를 바뀔 때만 알린다. 끄는 도중 목록이 사라져도 들린 채로 남기지 않는다 */
function useHeldReport(onHeldChange: (isHeld: boolean) => void) {
  const [timers] = useState(() => createTimerSlots<'drop'>());
  const isHeldRef = useRef(false);

  const report = (isHeld: boolean) => {
    timers.clear('drop');
    if (isHeldRef.current !== isHeld) {
      isHeldRef.current = isHeld;
      onHeldChange(isHeld);
    }
  };

  const reportUnmounted = useEffectEvent(() => report(false));
  useEffect(() => () => reportUnmounted(), []);

  return {
    report,
    reportDropped: () => timers.set('drop', () => report(false), DROP_ANIMATION_MS),
  };
}
