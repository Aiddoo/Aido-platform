import { ErrorCode } from '@aido/api/errors';
import type { ErrorReporter } from '@src/core/ports/error-reporter';
import { NetworkError, ServerError } from '@src/shared/errors';
import {
  createErrorReporterStub,
  createTestDi,
  createApiError,
  silenceConsole,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { useSuspenseQuery } from '@tanstack/react-query';
import { fireEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StrictMode, Suspense } from 'react';
import { useErrorBoundary } from 'react-error-boundary';
import { Pressable, Text } from 'react-native';

import { OverlayProvider } from '../overlay/overlay-provider';
import { useOverlay } from '../overlay/use-overlay';
import { QueryErrorBoundary } from './query-error-boundary';

const Thrower = ({ error }: { error: Error }) => {
  throw error;
};

const MaybeThrower = ({ shouldThrow }: { shouldThrow: boolean }) => {
  if (shouldThrow) {
    throw new ServerError(503);
  }
  return <Text testID="healthy-content">정상 화면</Text>;
};

const AsyncErrorScreen = ({ error }: { error: Error }) => {
  const { showBoundary } = useErrorBoundary();
  return (
    <Pressable onPress={() => showBoundary(error)} testID="submit-error">
      <Text>Submit</Text>
    </Pressable>
  );
};

const OverlayErrorScreen = ({ error }: { error: Error }) => {
  const overlay = useOverlay();
  return (
    <Pressable
      testID="open-error-overlay"
      onPress={() => {
        overlay.open(() => <AsyncErrorScreen error={error} />);
      }}
    >
      <Text>Open</Text>
    </Pressable>
  );
};

describe('QueryErrorBoundary 관측', () => {
  let errorReporter: jest.Mocked<ErrorReporter>;

  beforeEach(() => {
    errorReporter = createErrorReporterStub();
    // React가 잡힌 렌더 에러를 console.error로 중복 출력하는 것 억제
    silenceConsole('error');
  });

  const renderWithBoundary = (error: Error) =>
    renderScreen(
      <QueryErrorBoundary>
        <Thrower error={error} />
      </QueryErrorBoundary>,
      { di: createTestDi({ ports: { errorReporter } }) },
    );

  it('일시 401(auth-transition)은 에러 이벤트 대신 warning 메시지로 즉시 남긴다', async () => {
    // Given
    // 콜드 스타트 컨테인먼트: 카드가 떠도 Sentry가 무음이면 원인 추적이 불가능하다
    const error = createApiError(ErrorCode.AUTH_0101, { message: '인증 정보가 올바르지 않아요' });

    // When
    await renderWithBoundary(error);

    // Then
    // 에러 이슈(PRODUCTION-3) 소음 없이, 발생 사실은 즉시 관측된다
    expect(errorReporter.captureException).not.toHaveBeenCalled();
    expect(errorReporter.captureMessage).toHaveBeenCalledWith(
      'query_boundary_auth_contained',
      expect.objectContaining({ severity: 'warning', feature: 'error_boundary' }),
    );
  });

  it('fallback이 안내하는 404 상태(위치 미등록)는 예외 이슈 없이 breadcrumb만 남긴다', async () => {
    // Given
    const error = createApiError(ErrorCode.WEATHER_1902, {
      message: '위치 정보가 등록되지 않았어요',
    });

    // When
    await renderWithBoundary(error);

    // Then
    expect(errorReporter.captureException).not.toHaveBeenCalled();
    expect(errorReporter.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'query_boundary_expected_state' }),
    );
  });

  it.each([
    ['기능 꺼짐 403(INVITE_2105)', createApiError(ErrorCode.INVITE_2105, { message: '꺼짐' })],
    [
      '끊긴 친구의 할 일 403(FOLLOW_0906)',
      createApiError(ErrorCode.FOLLOW_0906, { message: '볼 수 없음' }),
    ],
    ['권한 없음 403', createApiError(ErrorCode.AUTH_0108, { message: '권한 없음' })],
  ])('%s는 다시 해도 같은 상태라 이슈 없이 breadcrumb만 남긴다', async (_case, error) => {
    // When
    await renderWithBoundary(error);

    // Then
    expect(errorReporter.captureException).not.toHaveBeenCalled();
    expect(errorReporter.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'query_boundary_expected_state',
        data: { code: error.code, statusCode: 403 },
      }),
    );
  });

  it('연결 오류는 이슈 없이 network breadcrumb만 남긴다', async () => {
    // When
    await renderWithBoundary(new NetworkError());

    // Then
    expect(errorReporter.captureException).not.toHaveBeenCalled();
    expect(errorReporter.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'network', message: 'query_boundary_connectivity' }),
    );
  });

  it('진짜 장애(재시도 소진 후)는 실패한 요청을 태그로 붙여 에러 이벤트로 리포트한다', async () => {
    // Given
    const error = new ServerError(503, {
      serverCode: ErrorCode.SYS_0005,
      details: null,
      requestId: 'req-1',
      request: { method: 'GET', endpoint: '/v1/todos' },
    });

    // When
    await renderWithBoundary(error);

    // Then
    expect(errorReporter.captureException).toHaveBeenCalledWith(error, {
      feature: 'error_boundary',
      statusCode: 503,
      serverErrorCode: ErrorCode.SYS_0005,
      method: 'GET',
      endpoint: '/v1/todos',
    });
    expect(errorReporter.captureMessage).not.toHaveBeenCalled();
  });

  it('같은 조회를 그리는 두 자리가 함께 실패해도 한 번의 실패로 세어 문의하기를 아직 보이지 않는다', async () => {
    // Given
    const error = new ServerError(503);

    // When
    const screen = await renderScreen(
      <QueryErrorBoundary>
        <Thrower error={error} />
        <Thrower error={error} />
      </QueryErrorBoundary>,
      { di: createTestDi({ ports: { errorReporter } }) },
    );

    // Then
    expect(screen.queryByTestId('query-error-inquiry')).toBeNull();
    expect(errorReporter.captureException).toHaveBeenCalledTimes(1);
  });

  it('기본 fallback의 문의하기는 두 번째 실패부터 보이고 진단 코드·서버 코드·요청 ID를 담은 초안으로 문의 화면을 연다', async () => {
    // Given
    const screen = await renderWithBoundary(
      new ServerError(503, {
        serverCode: ErrorCode.SYS_0005,
        details: null,
        requestId: 'req-1',
        request: null,
      }),
    );

    expect(screen.queryByTestId('query-error-inquiry')).toBeNull();
    await fireEvent.press(screen.getByTestId('query-error-retry'));

    // When
    await fireEvent.press(screen.getByTestId('query-error-inquiry'));

    // Then
    expect(screen.getByText('다시 시도')).toBeTruthy();
    expect(jest.mocked(router.navigate)).toHaveBeenCalledWith({
      pathname: '/settings/inquiry',
      params: {
        category: 'BUG_REPORT',
        content: expect.stringMatching(/진단 코드: \S+ \/ 오류 코드: SYS_0005 \/ 요청 ID: req-1/),
      },
    });
  });

  it('날짜 query key가 바뀌면 이전 날짜의 error fallback을 해제한다', async () => {
    // Given
    const screen = await renderScreen(
      <QueryErrorBoundary resetKeys={['2026-07-14']}>
        <MaybeThrower shouldThrow />
      </QueryErrorBoundary>,
      { di: createTestDi({ ports: { errorReporter } }) },
    );
    expect(screen.queryByTestId('healthy-content')).toBeNull();

    // When
    await screen.rerender(
      <QueryErrorBoundary resetKeys={['2026-07-15']}>
        <MaybeThrower shouldThrow={false} />
      </QueryErrorBoundary>,
    );

    // Then
    expect(screen.getByTestId('healthy-content')).toBeTruthy();
  });

  it('화면의 useErrorBoundary에 context를 제공하고 제출 오류를 기존 fallback에서 처리한다', async () => {
    // Given
    const error = new ServerError(503);
    const screen = await renderScreen(
      <QueryErrorBoundary fallback={() => <Text testID="submit-fallback">Retry</Text>}>
        <AsyncErrorScreen error={error} />
      </QueryErrorBoundary>,
      { di: createTestDi({ ports: { errorReporter } }) },
    );

    // When
    await fireEvent.press(screen.getByTestId('submit-error'));

    // Then
    expect(screen.getByTestId('submit-fallback')).toBeTruthy();
    expect(errorReporter.captureException).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ feature: 'error_boundary' }),
    );
  });

  it('OverlayProvider가 별도로 마운트한 overlay에도 오류 context를 전달한다', async () => {
    // Given
    const error = new ServerError(503);
    const screen = await renderScreen(
      <QueryErrorBoundary fallback={() => <Text testID="overlay-fallback">Retry</Text>}>
        <OverlayProvider>
          <OverlayErrorScreen error={error} />
        </OverlayProvider>
      </QueryErrorBoundary>,
      { di: createTestDi({ ports: { errorReporter } }) },
    );

    await fireEvent.press(screen.getByTestId('open-error-overlay'));
    expect(screen.getByTestId('submit-error')).toBeTruthy();

    // When
    await fireEvent.press(screen.getByTestId('submit-error'));

    // Then
    expect(screen.getByTestId('overlay-fallback')).toBeTruthy();
    expect(errorReporter.captureException).toHaveBeenCalledTimes(1);
    expect(errorReporter.captureException).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ feature: 'error_boundary' }),
    );
  });
});

describe('QueryErrorBoundary 다시 들어온 화면', () => {
  // 서비스가 늘 같은 오류 객체를 던져도 되풀이하지 않는지 함께 본다
  const failure = new ServerError(503);
  const fetchBody = jest.fn<Promise<string>, []>();
  const fetchComments = jest.fn<Promise<string>, []>();

  beforeEach(() => {
    fetchBody.mockReset();
    fetchComments.mockReset();
    silenceConsole('error');
  });

  const Body = () => {
    const { data } = useSuspenseQuery({ queryKey: ['body'], queryFn: fetchBody });
    return <Text>{data}</Text>;
  };

  const Comments = () => {
    const { data } = useSuspenseQuery({ queryKey: ['comments'], queryFn: fetchComments });
    return <Text>{data}</Text>;
  };

  const BodyScreen = () => (
    <QueryErrorBoundary fallback={() => <Text>본문 오류</Text>}>
      <Suspense fallback={<Text>불러오는 중</Text>}>
        <Body />
      </Suspense>
    </QueryErrorBoundary>
  );

  const BodyWithCommentsScreen = () => (
    <QueryErrorBoundary fallback={() => <Text>본문 오류</Text>}>
      <Suspense fallback={<Text>불러오는 중</Text>}>
        <Body />
        <QueryErrorBoundary resetScope="parent" fallback={() => <Text>댓글 오류</Text>}>
          <Comments />
        </QueryErrorBoundary>
      </Suspense>
    </QueryErrorBoundary>
  );

  it.each([
    ['보통', <BodyScreen key="screen" />],
    [
      'StrictMode',
      <StrictMode key="screen">
        <BodyScreen />
      </StrictMode>,
    ],
  ])('실패한 화면에 다시 들어오면 옛 오류 대신 새로 받는다(%s)', async (_mode, bodyScreen) => {
    // Given
    const errorReporter = createErrorReporterStub();
    fetchBody.mockRejectedValueOnce(failure).mockResolvedValueOnce('본문');
    const screen = await renderScreen(bodyScreen, {
      di: createTestDi({ ports: { errorReporter } }),
    });
    expect(await screen.findByText('본문 오류')).toBeTruthy();
    await screen.rerender(<Text>다른 화면</Text>);

    // When
    await screen.rerender(bodyScreen);

    // Then
    expect(await screen.findByText('본문')).toBeTruthy();
    expect(fetchBody).toHaveBeenCalledTimes(2);
    expect(errorReporter.captureException).toHaveBeenCalledTimes(1);
  });

  it('다시 들어와 새로 받은 것도 실패하면 한 번만 받고 오류를 보인다', async () => {
    // Given
    fetchBody.mockRejectedValue(failure);
    const screen = await renderScreen(<BodyScreen />);
    expect(await screen.findByText('본문 오류')).toBeTruthy();
    await screen.rerender(<Text>다른 화면</Text>);

    // When
    await screen.rerender(<BodyScreen />);

    // Then
    expect(await screen.findByText('본문 오류')).toBeTruthy();
    await screen.rerender(<BodyScreen />);
    expect(screen.getByText('본문 오류')).toBeTruthy();
    expect(fetchBody).toHaveBeenCalledTimes(2);
  });

  it('바깥 범위를 함께 쓰는 안쪽 경계의 옛 오류도 다시 들어오면 새로 받는다', async () => {
    // Given
    fetchBody.mockResolvedValue('본문');
    fetchComments.mockRejectedValueOnce(failure).mockResolvedValueOnce('댓글');
    const screen = await renderScreen(<BodyWithCommentsScreen />);
    expect(await screen.findByText('댓글 오류')).toBeTruthy();
    // 처음 실패는 한 번만 받는다
    expect(fetchComments).toHaveBeenCalledTimes(1);
    await screen.rerender(<Text>다른 화면</Text>);

    // When
    await screen.rerender(<BodyWithCommentsScreen />);

    // Then
    expect(await screen.findByText('댓글')).toBeTruthy();
    expect(fetchComments).toHaveBeenCalledTimes(2);
  });

  it.each(['own', 'parent'] as const)(
    '실패한 탭을 떠났다 돌아오면 옛 오류 대신 새로 받는다(%s)',
    async (resetScope) => {
      // Given
      fetchBody.mockRejectedValueOnce(failure).mockResolvedValueOnce('본문');
      const createTabs = (tab: 'body' | 'other') => (
        <QueryErrorBoundary>
          <QueryErrorBoundary
            resetKeys={[tab]}
            resetScope={resetScope}
            fallback={() => <Text>본문 오류</Text>}
          >
            <Suspense fallback={<Text>불러오는 중</Text>}>
              {tab === 'body' ? <Body /> : <Text>다른 탭</Text>}
            </Suspense>
          </QueryErrorBoundary>
        </QueryErrorBoundary>
      );
      const screen = await renderScreen(createTabs('body'));
      expect(await screen.findByText('본문 오류')).toBeTruthy();
      await screen.rerender(createTabs('other'));
      expect(await screen.findByText('다른 탭')).toBeTruthy();

      // When
      await screen.rerender(createTabs('body'));

      // Then
      expect(await screen.findByText('본문')).toBeTruthy();
      expect(fetchBody).toHaveBeenCalledTimes(2);
    },
  );
});
