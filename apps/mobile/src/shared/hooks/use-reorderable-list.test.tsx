import { setupFakeTimersPerTest } from '@src/testing/core';
import { renderScreenHook } from '@src/testing/render';
import { act } from '@testing-library/react-native';

import { useReorderableList } from './use-reorderable-list';

type Item = { id: number; title?: string };

const A = { id: 1 };
const B = { id: 2 };
const C = { id: 3 };

interface ReorderableListProps {
  items: Item[];
  updatedAt?: number;
  isPending: boolean;
  error?: unknown;
}

async function renderReorderableList({
  isOptimistic,
  ...initial
}: Pick<ReorderableListProps, 'items' | 'updatedAt'> & {
  isOptimistic?: (item: Item) => boolean;
}) {
  const onReorder = jest.fn();
  const onHeldChange = jest.fn();
  const initialProps: ReorderableListProps = { ...initial, isPending: false };
  const view = await renderScreenHook(
    (props: ReorderableListProps) =>
      useReorderableList({
        ...props,
        getItemId: (item: Item) => item.id,
        ...(isOptimistic != null && { isOptimistic }),
        onReorder,
        onHeldChange,
      }),
    { initialProps },
  );

  return { ...view, onReorder, onHeldChange };
}

describe('useReorderableList', () => {
  it('놓으면 응답이 오고 서버 값이 새로 올 때까지 옮긴 순서를 붙잡는다', async () => {
    // Given
    const { result, rerender, onReorder } = await renderReorderableList({
      items: [A, B, C],
      updatedAt: 1,
    });

    // When
    await act(async () => {
      result.current.onReorder({ from: 0, to: 2 });
    });
    await rerender({ items: [A, B, C], updatedAt: 1, isPending: true });

    // Then
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual([B, C, A]);
    expect(result.current.dragEnabled).toBe(false);

    // When
    await rerender({ items: [A, B, C], updatedAt: 1, isPending: false });

    // Then
    expect(result.current.data).toEqual([B, C, A]);

    // When
    await rerender({ items: [B, C, A], updatedAt: 2, isPending: false });

    // Then
    expect(result.current.data).toEqual([B, C, A]);
    expect(result.current.dragEnabled).toBe(true);
  });

  it('요청이 실패해 같은 순서가 다시 오면 서버 순서로 돌아간다', async () => {
    // Given
    const { result, rerender } = await renderReorderableList({ items: [A, B], updatedAt: 1 });
    await act(async () => {
      result.current.onReorder({ from: 0, to: 1 });
    });

    // When
    await rerender({ items: [A, B], updatedAt: 2, isPending: false });

    // Then
    expect(result.current.data).toEqual([A, B]);
  });

  it('라이브러리 셀이 한 렌더 전의 끌기 시작 콜백을 불러도 임시 행이 서버 행으로 바뀐 지금 목록의 순서를 보낸다', async () => {
    // Given
    const optimistic = { id: -1 };
    const saved = { id: 4 };
    const { result, rerender, onReorder } = await renderReorderableList({
      items: [A, optimistic],
      updatedAt: 1,
    });
    // 셀은 렌더 뒤 layout effect에서야 새 콜백을 받아 확정 렌더가 끝난 뒤에도 그 전 콜백을 쥔다
    const staleOnDragStart = result.current.onDragStart;
    await rerender({ items: [A, saved], updatedAt: 2, isPending: false });

    // When
    await act(async () => {
      staleOnDragStart();
    });
    await act(async () => {
      result.current.onReorder({ from: 1, to: 0 });
    });

    // Then
    expect(onReorder).toHaveBeenCalledWith({
      instruction: { movedId: 4, targetId: 1, position: 'before' },
      items: [saved, A],
    });
  });

  it('임시 행이 있으면 끌 수 없고 그래도 임시 행 뒤로 놓인 끌기는 순서를 보내지 않고 서버 순서로 돌아간다', async () => {
    // Given
    const optimistic = { id: -1 };
    const { result, onReorder } = await renderReorderableList({
      items: [A, B, optimistic],
      updatedAt: 1,
      isOptimistic: (item) => item.id < 0,
    });

    // Then
    expect(result.current.dragEnabled).toBe(false);

    // When
    await act(async () => {
      result.current.onDragStart();
    });
    await act(async () => {
      result.current.onReorder({ from: 0, to: 2 });
    });

    // Then
    expect(onReorder).not.toHaveBeenCalled();
    expect(result.current.data).toEqual([A, B, optimistic]);
  });

  it('응답을 기다리는 동안 들어온 서버 값은 끝난 뒤에 반영한다', async () => {
    // Given
    const { result, rerender } = await renderReorderableList({ items: [A, B], updatedAt: 1 });
    await act(async () => {
      result.current.onReorder({ from: 0, to: 1 });
    });

    // When
    await rerender({ items: [A, B, C], updatedAt: 2, isPending: true });

    // Then
    expect(result.current.data).toEqual([B, A]);

    // When
    await rerender({ items: [A, B, C], updatedAt: 2, isPending: false });

    // Then
    expect(result.current.data).toEqual([A, B, C]);
  });

  it('저장이 실패하면 서버 값을 다시 받지 못해도 원래 순서로 돌아간다', async () => {
    // Given
    const { result, rerender } = await renderReorderableList({ items: [A, B, C], updatedAt: 1 });
    await act(async () => {
      result.current.onReorder({ from: 0, to: 2 });
    });
    await rerender({ items: [A, B, C], updatedAt: 1, isPending: true });

    // When
    await rerender({
      items: [A, B, C],
      updatedAt: 1,
      isPending: false,
      error: new Error('offline'),
    });

    // Then
    expect(result.current.data).toEqual([A, B, C]);
    expect(result.current.isHolding).toBe(false);
  });

  it('한 번 실패한 뒤 다시 옮기면 앞 실패의 오류가 남아 있어도 새 순서를 붙잡는다', async () => {
    // Given
    const failed = {
      items: [A, B, C],
      updatedAt: 1,
      isPending: false,
      error: new Error('offline'),
    };
    const { result, rerender } = await renderReorderableList({ items: [A, B, C], updatedAt: 1 });
    await act(async () => {
      result.current.onReorder({ from: 0, to: 2 });
    });
    await rerender(failed);

    // When
    await act(async () => {
      result.current.onReorder({ from: 0, to: 1 });
    });

    // Then
    expect(result.current.data).toEqual([B, A, C]);

    // When
    await rerender({ ...failed, error: new Error('offline') });

    // Then
    expect(result.current.data).toEqual([A, B, C]);
  });

  it('저장하는 동안 고친 행은 새 자리에서 고친 내용으로 한 번만 보인다', async () => {
    // Given
    const { result, rerender } = await renderReorderableList({ items: [A, B, C], updatedAt: 1 });
    await act(async () => {
      result.current.onReorder({ from: 0, to: 2 });
    });
    const renamed = { id: 1, title: '고친 제목' };

    // When
    await rerender({ items: [renamed, B, C], updatedAt: 2, isPending: true });

    // Then
    expect(result.current.data).toEqual([B, C, renamed]);
  });

  it('받은 시각을 넘기지 않는 목록은 저장이 끝나고 목록이 바뀌면 그 목록을 보인다', async () => {
    // Given
    const items = [A, B, C];
    const { result, rerender } = await renderReorderableList({ items });
    await act(async () => {
      result.current.onReorder({ from: 0, to: 2 });
    });
    await rerender({ items, isPending: false });

    // Then
    expect(result.current.data).toEqual([B, C, A]);

    // When
    await rerender({ items: [C, B, A], isPending: false });

    // Then
    expect(result.current.data).toEqual([C, B, A]);
  });

  describe('moveItem', () => {
    it.each([
      { id: 1, offset: 1 as const, expected: [B, A, C] },
      { id: 3, offset: -1 as const, expected: [A, C, B] },
    ])('$id번을 $offset칸 옮기면 끌기와 같은 길로 저장한다', async ({ id, offset, expected }) => {
      // Given
      const { result, onReorder } = await renderReorderableList({
        items: [A, B, C],
        updatedAt: 1,
      });

      // When
      await act(async () => {
        result.current.moveItem(id, offset);
      });

      // Then
      expect(onReorder).toHaveBeenCalledWith(expect.objectContaining({ items: expected }));
      expect(result.current.data).toEqual(expected);
    });

    it.each([
      { name: '첫 줄을 위로', id: 1, offset: -1 as const },
      { name: '마지막 줄을 아래로', id: 3, offset: 1 as const },
      { name: '목록에 없는 줄을', id: 9, offset: 1 as const },
    ])('$name 옮기면 그대로 둔다', async ({ id, offset }) => {
      // Given
      const { result, onReorder } = await renderReorderableList({
        items: [A, B, C],
        updatedAt: 1,
      });

      // When
      await act(async () => {
        result.current.moveItem(id, offset);
      });

      // Then
      expect(onReorder).not.toHaveBeenCalled();
      expect(result.current.data).toEqual([A, B, C]);
    });

    it('앞 순서를 저장하는 중이거나 끄는 중이면 그대로 둔다', async () => {
      // Given
      const { result, rerender, onReorder } = await renderReorderableList({
        items: [A, B, C],
        updatedAt: 1,
      });
      await rerender({ items: [A, B, C], updatedAt: 1, isPending: true });

      // When
      await act(async () => {
        result.current.moveItem(1, 1);
      });
      await rerender({ items: [A, B, C], updatedAt: 1, isPending: false });
      await act(async () => {
        result.current.onDragStart();
      });
      await act(async () => {
        result.current.moveItem(1, 1);
      });

      // Then
      expect(onReorder).not.toHaveBeenCalled();
    });
  });

  describe('onHeldChange', () => {
    setupFakeTimersPerTest();

    // 가짜 타이머에서는 worklet이 JS로 넘긴 일도 시계를 돌려야 실행된다
    const runWorklet = (worklet: () => void) =>
      act(async () => {
        worklet();
        await jest.advanceTimersByTimeAsync(0);
      });

    it('집으면 알리고 옮겨 놓으면 제자리에 내려앉은 뒤에 풀린다', async () => {
      // Given
      const { result, onHeldChange } = await renderReorderableList({
        items: [A, B],
        updatedAt: 1,
      });

      // When
      await runWorklet(() => result.current.onDragStart());
      await act(async () => {
        result.current.onDragEnd({ from: 0, to: 1 });
        await jest.advanceTimersByTimeAsync(199);
      });
      const callsBeforeLanding = [...onHeldChange.mock.calls];
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });

      // Then
      expect(callsBeforeLanding).toEqual([[true]]);
      expect(onHeldChange.mock.calls).toEqual([[true], [false]]);
    });

    it('제자리에 놓으면 바로 풀린다', async () => {
      // Given
      const { result, onHeldChange } = await renderReorderableList({
        items: [A, B],
        updatedAt: 1,
      });
      await runWorklet(() => result.current.onDragStart());

      // When
      await runWorklet(() => result.current.onDragEnd({ from: 0, to: 0 }));

      // Then
      expect(onHeldChange.mock.calls).toEqual([[true], [false]]);
    });

    it('끄는 도중 목록이 사라지면 풀린다', async () => {
      // Given
      const { result, unmount, onHeldChange } = await renderReorderableList({
        items: [A, B],
        updatedAt: 1,
      });
      await runWorklet(() => result.current.onDragStart());

      // When
      await unmount();

      // Then
      expect(onHeldChange.mock.calls).toEqual([[true], [false]]);
    });
  });
});
