import '@src/shared/i18n/init';
import { ErrorCode } from '@aido/api/errors';
import { fail } from '@src/core/errors/result';
import {
  createHttpClientStub,
  createRouteParamsFake,
  createTestDi,
  setupFakeTimersPerTest,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { act, screen } from '@testing-library/react-native';

import { createTodoApiError } from '../../__tests__/todo.fixtures';
import { FriendCalendar } from './friend-calendar';

const FRIEND_ID = 'clz7x5p8k0005qz0z8z8z8z8z';

describe('FriendCalendar', () => {
  setupFakeTimersPerTest({ now: new Date(2026, 11, 25, 9) });

  it('볼 수 없는 친구면 보고 있는 달 하나만 묻고, 한 해 보기를 두지 않는다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.get.mockResolvedValue(fail(createTodoApiError({ code: ErrorCode.FOLLOW_0906 })));
    createRouteParamsFake({ friendId: FRIEND_ID, view: 'year' });

    // When
    await renderScreen(<FriendCalendar />, {
      di: createTestDi({ ports: { httpClient } }),
      withLocalDate: true,
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });

    // Then
    expect(httpClient.get).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('캘린더 표시를 불러오지 못했어요')).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.getByRole('button', { name: '2026년 12월 25일' })).toBeSelected();
  });
});
