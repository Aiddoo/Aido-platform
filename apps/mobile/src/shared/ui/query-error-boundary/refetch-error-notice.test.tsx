import { setupFakeTimersPerTest } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { fireEvent, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';

import { RefetchErrorNotice } from './refetch-error-notice';

const NOW = new Date('2026-12-27T03:00:00.000Z');
const TWELVE_MINUTES_MS = 12 * 60 * 1000;

type Query = ComponentProps<typeof RefetchErrorNotice>['query'];

function createQuery(overrides: Partial<Query> = {}): Query {
  return {
    isRefetchError: true,
    isFetching: false,
    dataUpdatedAt: NOW.getTime() - TWELVE_MINUTES_MS,
    refetch: jest.fn(),
    ...overrides,
  };
}

describe('RefetchErrorNotice', () => {
  setupFakeTimersPerTest({ now: NOW });

  it('새로 받지 못하면 언제 받은 내용인지 알리고 다시 시도가 다시 받는다', async () => {
    // Given
    const query = createQuery();
    await renderScreen(<RefetchErrorNotice query={query} />, { withLocalDate: true });

    // When
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));

    // Then
    expect(screen.getByText('새로 불러오지 못했어요 · 12분 전')).toBeOnTheScreen();
    expect(query.refetch).toHaveBeenCalledTimes(1);
  });

  it('다시 받는 동안에는 다시 누를 수 없다', async () => {
    // When
    await renderScreen(<RefetchErrorNotice query={createQuery({ isFetching: true })} />, {
      withLocalDate: true,
    });

    // Then
    expect(screen.getByText('다시 불러오고 있어요')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
  });
});
