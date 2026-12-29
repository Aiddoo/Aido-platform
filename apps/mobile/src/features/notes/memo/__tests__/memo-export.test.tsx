import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import {
  createCurrentUserDto,
  createUser,
} from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { NetworkError } from '@src/shared/errors';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createPendingResponse,
  createMemoryObservableSyncStorage,
  createMemorySyncStorage,
  createSystemShareGatewayStub,
  createTestDi,
  createTestQueryClient,
  getTrackedEvents,
  respondByPath,
} from '@src/testing/core';
import type { TestPortOverrides } from '@src/testing/di';
import { pressTwiceInSameFrame } from '@src/testing/press';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { MemoExportNotice } from '../components/memo-export-notice';
import { MemoExportRow } from '../components/memo-export-row';
import { useIsMemoExportOffered } from '../hooks/use-is-memo-export-offered';
import { createMemoDto, createMemoListDto } from './memo.fixtures';

const ME = createCurrentUserDto();
const MEMOS = ok(createMemoListDto([createMemoDto({ content: '장보기' })]));
const NO_MEMOS = ok(createMemoListDto([]));

function createServer(memos: typeof MEMOS) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(respondByPath({ 'v1/auth/me': ok(ME), 'v1/memos': memos }));
  return httpClient;
}

function countMemoRequests(httpClient: ReturnType<typeof createHttpClientStub>) {
  return httpClient.get.mock.calls.filter(([path]) => path === 'v1/memos').length;
}

function render(ui: Parameters<typeof renderScreen>[0], ports: TestPortOverrides) {
  return renderScreen(ui, {
    di: createTestDi({ ports }),
    withLocalDate: true,
    withOverlay: true,
  });
}

setupFakeTimersPerTest({ advanceTimers: true });

/** 줄은 내 정보를 안 뒤에만 그려진다(`useHasExportableMemo`). 화면처럼 내 정보가 캐시에 있는 채로 시작한다 */
function createSignedInQueryClient() {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: ME.userId }));
  return queryClient;
}

describe('MemoExportRow', () => {
  it('같은 프레임에 두 번 눌러도 공유 창은 한 번 열리고 메모 수만 남긴다', async () => {
    // Given
    const analytics = createAnalyticsStub();
    const systemShare = createSystemShareGatewayStub();
    await render(<MemoExportRow />, {
      httpClient: createServer(MEMOS),
      analytics,
      systemShare,
      queryClient: createSignedInQueryClient(),
    });

    // When
    await pressTwiceInSameFrame(await screen.findByText('메모 내보내기'));

    // Then
    await waitFor(() =>
      expect(getTrackedEvents(analytics, 'memo_export_opened')).toEqual([{ memo_count: 1 }]),
    );
    expect(systemShare.shareTextFile).toHaveBeenCalledTimes(1);
  });

  it('서로 다른 진입점에서 동시에 내보내도 한 번만 조회하고 공유창 하나만 연다', async () => {
    // Given
    const httpClient = createServer(MEMOS);
    const systemShare = createSystemShareGatewayStub();
    const availability = createPendingResponse(true);
    systemShare.isFileShareAvailable.mockReturnValue(availability.response);
    await render(
      <>
        <MemoExportRow />
        <MemoExportNotice />
      </>,
      {
        httpClient,
        systemShare,
        queryClient: createSignedInQueryClient(),
      },
    );
    const actions = await screen.findAllByText('메모 내보내기');

    // When
    await act(async () => {
      await Promise.all(actions.map((action) => fireEvent.press(action)));
      availability.settle();
    });

    // Then
    await waitFor(() => expect(systemShare.shareTextFile).toHaveBeenCalledTimes(1));
    expect(actions).toHaveLength(2);
    expect(countMemoRequests(httpClient)).toBe(1);
  });

  it('연결이 끊겨 받지 못하면 이유를 알리고, 다시 누르면 공유 창이 열린다', async () => {
    // Given
    const httpClient = createServer(MEMOS);
    const systemShare = createSystemShareGatewayStub();
    await render(<MemoExportRow />, {
      httpClient,
      systemShare,
      queryClient: createSignedInQueryClient(),
    });
    const row = await screen.findByText('메모 내보내기');
    httpClient.get.mockRejectedValue(new NetworkError());

    // When
    await fireEvent.press(row);

    // Then
    expect(await screen.findByText('인터넷 연결을 확인해주세요')).toBeOnTheScreen();
    expect(systemShare.shareTextFile).not.toHaveBeenCalled();

    // When
    // 연타를 막는 시간이 지난 뒤 다시 누른다
    await act(() => jest.advanceTimersByTimeAsync(1000));
    httpClient.get.mockResolvedValue(MEMOS);
    await fireEvent.press(row);

    // Then
    await waitFor(() => expect(systemShare.shareTextFile).toHaveBeenCalledTimes(1));
  });
});

/** 메모 안내가 첫 차례인 피드 자리 */
function FeedNotice() {
  const isOffered = useIsMemoExportOffered();

  return isOffered && <MemoExportNotice />;
}

describe('MemoExportNotice', () => {
  it('메모가 없으면 알리지 않는다', async () => {
    // Given
    const httpClient = createServer(NO_MEMOS);

    // When
    await render(<FeedNotice />, { httpClient });
    await waitFor(() => expect(countMemoRequests(httpClient)).toBe(1));

    // Then
    expect(screen.queryByText('메모 탭이 없어졌어요')).toBeNull();
  });

  it('저장한 메모가 없어도 이 기기에 쓰다 만 글이 있으면 알린다', async () => {
    // Given
    const draftStorage = createMemorySyncStorage();
    draftStorage.set(
      `aido_draft_v1:${ME.userId}:memo:create`,
      JSON.stringify({
        value: { content: '쓰다 만 글' },
        savedAt: Date.now(),
        sourceUpdatedAt: null,
      }),
    );

    // When
    await render(<FeedNotice />, { httpClient: createServer(NO_MEMOS), draftStorage });

    // Then
    expect(await screen.findByText('메모 탭이 없어졌어요')).toBeOnTheScreen();
  });

  it('메모가 있던 사람에게 알리고, 닫으면 로그아웃했다 돌아와도 다시 묻거나 띄우지 않는다', async () => {
    // Given
    const syncStorage = createMemoryObservableSyncStorage();
    const first = await render(<FeedNotice />, {
      httpClient: createServer(MEMOS),
      syncStorage,
    });
    expect(await screen.findByText('메모 탭이 없어졌어요')).toBeOnTheScreen();

    // When
    await fireEvent.press(screen.getByLabelText('메모 내보내기 안내 닫기'));

    // Then
    expect(screen.queryByText('메모 탭이 없어졌어요')).toBeNull();

    // When
    await first.unmount();
    first.di.sessionCleanupService.afterSignedOut();
    const httpClient = createServer(MEMOS);
    await render(<FeedNotice />, { httpClient, syncStorage });
    await waitFor(() =>
      expect(httpClient.get).toHaveBeenCalledWith('v1/auth/me', expect.anything()),
    );

    // Then
    expect(screen.queryByText('메모 탭이 없어졌어요')).toBeNull();
    expect(countMemoRequests(httpClient)).toBe(0);
  });
});
