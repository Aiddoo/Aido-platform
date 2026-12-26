import { ServerError } from '@src/shared/errors';
import { silenceConsole } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { fireEvent, screen } from '@testing-library/react-native';
import { Suspense } from 'react';
import { Text } from 'react-native';

import { QueryErrorBoundary } from './query-error-boundary';
import { QueryErrorFallback } from './query-error-fallback';
import { QueryErrorGroup } from './query-error-group';

const failure = new ServerError(503);
const fetchBody = jest.fn<Promise<string>, []>();
const fetchFriends = jest.fn<Promise<string>, []>();
const fetchMarks = jest.fn<Promise<string>, []>();

const Body = () => {
  const { data } = useSuspenseQuery({ queryKey: ['body'], queryFn: fetchBody });
  return <Text>{data}</Text>;
};

const Friends = () => {
  const { data } = useSuspenseQuery({ queryKey: ['friends'], queryFn: fetchFriends });
  return <Text>{data}</Text>;
};

/** 달력 표시처럼 경계 없이 `isError`로 그리는 조각 */
const Marks = () => {
  const { data, isError, refetch } = useQuery({ queryKey: ['marks'], queryFn: fetchMarks });
  return isError ? (
    <QueryErrorFallback.Inline message="표시 오류" reset={() => refetch()} />
  ) : (
    <Text>{data ?? '표시 없음'}</Text>
  );
};

const FeedScreen = () => (
  <QueryErrorGroup>
    <QueryErrorBoundary
      fallback={({ reset }) => <QueryErrorFallback.Inline message="친구 오류" reset={reset} />}
    >
      <Suspense>
        <Friends />
      </Suspense>
    </QueryErrorBoundary>
    <Marks />
    <QueryErrorBoundary
      fallback={({ reset }) => <QueryErrorFallback title="본문 오류" reset={reset} />}
    >
      <Suspense>
        <Body />
      </Suspense>
    </QueryErrorBoundary>
  </QueryErrorGroup>
);

describe('QueryErrorGroup', () => {
  beforeEach(() => {
    silenceConsole('error');
    fetchBody.mockReset().mockResolvedValue('본문');
    fetchFriends.mockReset().mockResolvedValue('친구');
    fetchMarks.mockReset().mockResolvedValue('표시');
  });

  it('모두 실패하면 본문 안내 하나만 보이고, 다시 시도 한 번이 모두 다시 받는다', async () => {
    // Given
    fetchBody.mockRejectedValueOnce(failure);
    fetchFriends.mockRejectedValueOnce(failure);
    fetchMarks.mockRejectedValueOnce(failure);
    await renderScreen(<FeedScreen />);
    expect(await screen.findByText('본문 오류')).toBeOnTheScreen();
    expect(screen.queryByText('친구 오류')).toBeNull();
    expect(screen.queryByText('표시 오류')).toBeNull();

    // When
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));

    // Then
    expect(await screen.findByText('본문')).toBeOnTheScreen();
    expect(await screen.findByText('친구')).toBeOnTheScreen();
    expect(await screen.findByText('표시')).toBeOnTheScreen();
    expect(fetchMarks).toHaveBeenCalledTimes(2);
  });

  it('본문을 받았으면 실패한 조각의 한 줄 안내를 보이고, 받은 본문은 다시 받지 않는다', async () => {
    // Given
    fetchFriends.mockRejectedValueOnce(failure);
    await renderScreen(<FeedScreen />);
    expect(await screen.findByText('친구 오류')).toBeOnTheScreen();
    expect(screen.getByText('본문')).toBeOnTheScreen();

    // When
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));

    // Then
    expect(await screen.findByText('친구')).toBeOnTheScreen();
    expect(fetchBody).toHaveBeenCalledTimes(1);
  });

  it('다시 받아도 본문이 또 실패하면 안내 하나를 다시 보인다', async () => {
    // Given
    fetchBody.mockRejectedValue(failure);
    fetchFriends.mockRejectedValue(failure);
    await renderScreen(<FeedScreen />);
    await screen.findByText('본문 오류');

    // When
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));

    // Then
    expect(await screen.findByText('본문 오류')).toBeOnTheScreen();
    expect(screen.queryByText('친구 오류')).toBeNull();
    expect(screen.getAllByRole('button', { name: '다시 시도' })).toHaveLength(1);
  });
});
