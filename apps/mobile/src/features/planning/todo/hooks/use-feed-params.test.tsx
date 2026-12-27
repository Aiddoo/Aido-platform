import { createDateKey } from '@src/testing/date-key';
import { renderScreenHook } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, renderHook } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import {
  useFeedAction,
  useFeedDateKey,
  useFeedFriendId,
  useFeedSelectedTodoId,
} from './use-feed-params';

const mockedUseLocalSearchParams = jest.mocked(useLocalSearchParams);
const FRIEND_ID = 'cmfriend000000000000000001';

describe('useFeedFriendId', () => {
  it('URL의 친구를 읽는다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ friendId: FRIEND_ID });

    // When
    const { result } = await renderHook(() => useFeedFriendId());

    // Then
    expect(result.current[0]).toBe(FRIEND_ID);
  });

  it('형식이 틀린 친구는 내 피드로 읽는다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ friendId: 'not-a-user' });

    // When
    const { result } = await renderHook(() => useFeedFriendId());

    // Then
    expect(result.current[0]).toBeUndefined();
  });

  it('친구를 바꾸면 이전 할 일 선택·댓글·요청 상태·한 해 보기를 지우고 날짜는 건드리지 않는다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ date: '2026-10-23', todoId: '5' });
    const { result } = await renderHook(() => useFeedFriendId());

    // When
    result.current[1](FRIEND_ID);

    // Then
    expect(jest.mocked(router.setParams).mock.calls[0]?.[0]).toStrictEqual({
      friendId: FRIEND_ID,
      todoId: undefined,
      comment: undefined,
      sort: undefined,
      action: undefined,
      view: undefined,
    });
  });

  it('나를 고르면 friendId를 지운다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ friendId: FRIEND_ID });
    const { result } = await renderHook(() => useFeedFriendId());

    // When
    result.current[1](undefined);

    // Then
    expect(router.setParams).toHaveBeenCalledWith(expect.objectContaining({ friendId: undefined }));
  });
});

describe('useFeedAction', () => {
  it.each([
    ['add-todo', 'add-todo'],
    ['delete-all', undefined],
    [undefined, undefined],
  ])('action=%s는 %s로 읽는다', async (action, expected) => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ action });

    // When
    const { result } = await renderHook(() => useFeedAction());

    // Then
    expect(result.current[0]).toBe(expected);
  });

  it('요청을 처리하면 action만 지운다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ action: 'add-todo', date: '2026-10-23' });
    const { result } = await renderHook(() => useFeedAction());

    // When
    result.current[1](undefined);

    // Then
    expect(jest.mocked(router.setParams).mock.calls[0]?.[0]).toStrictEqual({ action: undefined });
  });
});

describe('useFeedDateKey', () => {
  setupFakeTimersPerTest();

  async function setup(initialDate?: string) {
    let date = initialDate;
    jest.mocked(useLocalSearchParams).mockImplementation(() => ({ date }));
    jest.mocked(router.setParams).mockImplementation((next) => {
      date = typeof next?.date === 'string' ? next.date : undefined;
    });
    const rendered = await renderScreenHook(
      () => {
        const [selectedDateKey, setSelectedDateKey] = useFeedDateKey();
        return { selectedDateKey, setSelectedDateKey };
      },
      { withLocalDate: true },
    );
    return { ...rendered, readDate: () => date };
  }

  it('날짜를 지정한 딥링크는 처음부터 지정한 날짜를 보여준다', async () => {
    // Given
    jest.setSystemTime(new Date(2026, 6, 15, 12));
    // When
    const { result } = await setup('2026-07-13');
    // Then
    expect(result.current.selectedDateKey).toBe('2026-07-13');
    expect(router.setParams).not.toHaveBeenCalled();
  });

  it.each([undefined, 'today'])('오늘 보기 모드 %s는 자정 뒤 새 오늘을 따라간다', async (date) => {
    // Given
    jest.setSystemTime(new Date(2026, 6, 14, 23, 59, 59, 900));
    const { result } = await setup(date);
    // When
    await act(() => jest.advanceTimersByTimeAsync(200));
    // Then
    expect(result.current.selectedDateKey).toBe('2026-07-15');
    expect(router.setParams).not.toHaveBeenCalled();
  });

  it.each(['2026-07-13', '2026-07-16'])(
    '직접 고른 날짜 %s는 자정이 지나도 유지한다',
    async (date) => {
      // Given
      jest.setSystemTime(new Date(2026, 6, 14, 23, 59, 59, 900));
      const { result } = await setup(date);
      // When
      await act(() => jest.advanceTimersByTimeAsync(200));
      // Then
      expect(result.current.selectedDateKey).toBe(date);
      expect(router.setParams).not.toHaveBeenCalled();
    },
  );

  it('오늘 버튼을 누르면 고정 날짜를 해제하고 다음 자정도 따라간다', async () => {
    // Given
    jest.setSystemTime(new Date(2026, 6, 14, 23, 59, 59, 900));
    const { result, rerender, readDate } = await setup('2026-07-13');
    // When
    await act(() => result.current.setSelectedDateKey(createDateKey('2026-07-14')));
    await rerender(undefined);
    await act(() => jest.advanceTimersByTimeAsync(200));
    // Then
    expect(readDate()).toBeUndefined();
    expect(result.current.selectedDateKey).toBe('2026-07-15');
  });

  it('다른 날을 고르면 그 날짜를 URL에 남긴다', async () => {
    // Given
    jest.setSystemTime(new Date(2026, 6, 14, 12));
    const { result, rerender, readDate } = await setup();
    // When
    await act(() => result.current.setSelectedDateKey(createDateKey('2026-07-20')));
    await rerender(undefined);
    // Then
    expect(readDate()).toBe('2026-07-20');
    expect(result.current.selectedDateKey).toBe('2026-07-20');
  });

  it.each(['내일', '2026-13-40', ''])('잘못된 날짜 %s는 오늘로 읽는다', async (date) => {
    // Given
    jest.setSystemTime(new Date(2026, 6, 14, 12));
    // When
    const { result } = await setup(date);
    // Then
    expect(result.current.selectedDateKey).toBe('2026-07-14');
  });
});

describe('useFeedSelectedTodoId', () => {
  it('URL의 todoId를 숫자로 읽는다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ todoId: '42' });

    // When
    const { result } = await renderHook(() => useFeedSelectedTodoId());

    // Then
    expect(result.current[0]).toBe(42);
  });

  it('친구 피드에서도 같은 피드 화면의 todoId를 읽는다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ friendId: FRIEND_ID, todoId: '42' });

    // When
    const { result } = await renderHook(() => useFeedSelectedTodoId());

    // Then
    expect(result.current[0]).toBe(42);
  });

  it('잘못된 todoId는 선택 없음으로 본다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ todoId: 'abc' });

    // When
    const { result } = await renderHook(() => useFeedSelectedTodoId());

    // Then
    expect(result.current[0]).toBeUndefined();
  });

  it('다른 할 일을 고르면 이전 할 일의 댓글 위치와 정렬을 지운다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ todoId: '5', sort: 'POPULAR' });
    const { result } = await renderHook(() => useFeedSelectedTodoId());

    // When
    result.current[1](7);

    // Then
    expect(jest.mocked(router.setParams).mock.calls[0]?.[0]).toStrictEqual({
      todoId: '7',
      comment: undefined,
      sort: undefined,
    });
  });

  it('이미 고른 할 일을 다시 고르면 정렬과 댓글 위치를 그대로 둔다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ todoId: '7', sort: 'POPULAR' });
    const { result } = await renderHook(() => useFeedSelectedTodoId());

    // When
    result.current[1](7);

    // Then
    expect(router.setParams).not.toHaveBeenCalled();
  });

  it('undefined를 고르면 선택을 해제한다', async () => {
    // Given
    mockedUseLocalSearchParams.mockReturnValue({ todoId: '7' });
    const { result } = await renderHook(() => useFeedSelectedTodoId());

    // When
    result.current[1](undefined);

    // Then
    expect(router.setParams).toHaveBeenCalledWith(expect.objectContaining({ todoId: undefined }));
  });
});
