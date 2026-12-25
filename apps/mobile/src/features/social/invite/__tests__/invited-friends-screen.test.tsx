import '@src/shared/i18n/init';
import { INVITE_QUALIFICATION } from '@aido/api/vocabulary';
import { ok } from '@src/core/errors/result';
import type { RequestConfig } from '@src/core/ports/http-client';
import { countGetRequests } from '@src/features/planning/todo/__tests__/todo.test-utils';
import { MINUTE_MS, SECOND_MS } from '@src/shared/constants/time-units';
import { fromEpochMs, toEpochMs, toInstant } from '@src/shared/date/instant';
import {
  createHttpClientStub,
  createRouteParamsFake,
  createTestDi,
  respondByPath,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import InvitedFriendsScreen from '../../../../../app/(app)/(tabs)/(me,todos)/friends/invite/invitees';
import { createInviteDto, createInvitedFriendDto } from './invite.fixtures';

const FRIEND_ID = 'clz7x5p8k0005qz0z8z8z8z8z';
const NOW = toInstant('2026-11-05T03:00:00.000Z');
const NOT_FRIEND_ID = 'clz7x5p8k0020qz0z8z8z8z8z';

const STARTED_FRIEND = createInvitedFriendDto({
  userId: FRIEND_ID,
  name: '준호',
  userTag: 'B7TZ2NPD',
  status: 'JOINED',
  activeDayCount: 1,
});
const NOT_STARTED = createInvitedFriendDto({
  userId: NOT_FRIEND_ID,
  name: '서연',
  userTag: 'C8UA3PQE',
  status: 'JOINED',
  activeDayCount: 0,
  // 아직 친구가 아니거나 오늘 할 일이 있으면 서버가 이렇게 준다
  remindNudgeAvailability: { state: 'UNAVAILABLE', availableAt: null },
});
const STAMPED = createInvitedFriendDto({
  userId: 'clz7x5p8k0021qz0z8z8z8z8z',
  name: '하준',
  userTag: 'D9VB4RSF',
  status: 'QUALIFIED',
  activeDayCount: 2,
  qualifiedAt: '2026-11-04T10:00:00.000Z',
});
const EXPIRED = createInvitedFriendDto({
  userId: 'clz7x5p8k0022qz0z8z8z8z8z',
  name: '지우',
  userTag: 'E2WC5TUG',
  status: 'REJECTED',
  activeDayCount: 0,
  rejectionReason: 'EXPIRED',
});
const MONTHLY_CAPPED = createInvitedFriendDto({
  userId: 'clz7x5p8k0023qz0z8z8z8z8z',
  name: '도윤',
  userTag: 'F3XD6VWH',
  status: 'REJECTED',
  activeDayCount: 2,
  rejectionReason: 'INVITER_MONTHLY_CAP',
});

const ALL_INVITEES = [STARTED_FRIEND, NOT_STARTED, STAMPED, EXPIRED, MONTHLY_CAPPED];

interface ServerOptions {
  all?: typeof ALL_INVITEES;
  /** 발자국 대기(JOINED) 목록 */
  waiting?: typeof ALL_INVITEES;
}

function createInviteesServer({
  all = ALL_INVITEES,
  waiting = [STARTED_FRIEND, NOT_STARTED],
}: ServerOptions = {}) {
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(async (path: string, config?: RequestConfig) => {
    if (path === 'v1/invites/me/invitees') {
      const items = config?.params?.status === 'JOINED' ? waiting : all;
      return ok({ items, totalCount: items.length, hasMore: false });
    }
    return respondByPath({
      'v1/invites/me': ok(createInviteDto({ waitingCount: waiting.length })),
    })(path);
  });
  return httpClient;
}

async function renderInvitees({
  params = {},
  httpClient = createInviteesServer(),
}: {
  params?: Record<string, string>;
  httpClient?: ReturnType<typeof createInviteesServer>;
} = {}) {
  createRouteParamsFake(params);
  await renderScreen(<InvitedFriendsScreen />, {
    di: createTestDi({ ports: { httpClient } }),
    withLocalDate: true,
    withOverlay: true,
  });

  return { httpClient };
}

describe('InvitedFriendsScreen', () => {
  it('처음 열면 초대 요약과 전체 목록을 한 번씩만 받고, 콕 상태를 따로 묻지 않는다', async () => {
    // When
    const { httpClient } = await renderInvitees();
    await screen.findByLabelText('준호님 콕 찌르기');

    // Then
    expect(countGetRequests(httpClient)).toEqual({
      'v1/invites/me': 1,
      'v1/invites/me/invitees': 1,
    });
  });

  describe('행마다 발자국 상태를 알린다', () => {
    setupFakeTimersPerTest({ now: toEpochMs(NOW) });

    it('기다리는 친구는 서버가 준 마감까지 남은 날을, 끝난 친구는 결과를 보인다', async () => {
      // When
      await renderInvitees();

      // Then
      // 마감은 11-16 10:30Z이고 지금은 11-05 03:00Z라 12일이 남았다
      expect(await screen.findByText('#B7TZ2NPD · 12일 남았어요')).toBeOnTheScreen();
      expect(screen.getByText('#C8UA3PQE · 12일 남았어요')).toBeOnTheScreen();
      expect(screen.getByLabelText('발자국이 찍혔어요')).toBeOnTheScreen();
      expect(
        screen.getByText(`#E2WC5TUG · ${INVITE_QUALIFICATION.EXPIRE_AFTER_DAYS}일이 지났어요`),
      ).toBeOnTheScreen();
      expect(screen.getByText('#F3XD6VWH · 보상 한도를 채웠어요')).toBeOnTheScreen();
    });
  });

  it('아직 친구가 아니거나 오늘 할 일이 있는 사람에게는 콕 버튼을 두지 않는다', async () => {
    // When
    await renderInvitees({ httpClient: createInviteesServer({ all: [NOT_STARTED] }) });

    // Then
    expect(await screen.findByText('서연')).toBeOnTheScreen();
    expect(screen.queryByLabelText(/콕/u)).toBeNull();
  });

  it('콕 찌를 수 있는 친구의 버튼을 누르면 그 친구에게 보내는 콕 시트를 연다', async () => {
    // Given
    await renderInvitees();

    // When
    await fireEvent.press(await screen.findByLabelText('준호님 콕 찌르기'));

    // Then
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/users/[userId]/nudge',
      params: { userId: FRIEND_ID, name: '준호' },
    });
  });

  describe('방금 콕 찌른 친구', () => {
    const WAIT_MS = 10 * MINUTE_MS;
    const NUDGED_FRIEND = createInvitedFriendDto({
      ...STARTED_FRIEND,
      remindNudgeAvailability: {
        state: 'SENT',
        availableAt: fromEpochMs(toEpochMs(NOW) + WAIT_MS),
      },
    });
    setupFakeTimersPerTest({ now: toEpochMs(NOW) });

    it('보낸 모습을 보이고, 화면을 켜 둔 사이 다시 보낼 시각이 되면 다시 받지 않고 콕 버튼을 보인다', async () => {
      // Given
      const httpClient = createInviteesServer({ all: [NUDGED_FRIEND] });
      await renderInvitees({ httpClient });
      expect(await screen.findByLabelText('준호님에게 콕을 보냈어요')).toBeOnTheScreen();
      await act(() => jest.advanceTimersByTimeAsync(WAIT_MS - SECOND_MS));
      expect(screen.queryByLabelText('준호님 콕 찌르기')).toBeNull();

      // When
      await act(() => jest.advanceTimersByTimeAsync(SECOND_MS));

      // Then
      expect(screen.getByLabelText('준호님 콕 찌르기')).toBeOnTheScreen();
      expect(countGetRequests(httpClient)['v1/invites/me/invitees']).toBe(1);
    });

    it('누르면 콕 시트를 열지 않고 다시 보낼 수 있는 시각을 알린다', async () => {
      // Given
      await renderInvitees({ httpClient: createInviteesServer({ all: [NUDGED_FRIEND] }) });

      // When
      await fireEvent.press(await screen.findByLabelText('준호님에게 콕을 보냈어요'));

      // Then
      expect(await screen.findAllByText(/부터 다시 콕 찌를 수 있어요$/u)).not.toHaveLength(0);
      expect(router.push).not.toHaveBeenCalled();
    });
  });

  it('발자국 대기 탭으로 바꾸면 대기 친구만 다시 받는다', async () => {
    // Given
    const { httpClient } = await renderInvitees();
    await screen.findByText('하준');

    // When
    await fireEvent.press(screen.getByTestId('invitees-tab-waiting'));

    // Then
    await waitFor(() => expect(screen.queryByText('하준')).toBeNull());
    expect(screen.getByText('준호')).toBeOnTheScreen();
    expect(screen.getByText('서연')).toBeOnTheScreen();
    expect(
      httpClient.get.mock.calls.filter(
        ([path, config]) =>
          path === 'v1/invites/me/invitees' && config?.params?.status === 'JOINED',
      ),
    ).toHaveLength(1);
  });

  it('기다리는 친구가 없으면 대기 탭에 빈 안내를 보인다', async () => {
    // When
    await renderInvitees({
      params: { view: 'waiting' },
      httpClient: createInviteesServer({ waiting: [] }),
    });

    // Then
    expect(await screen.findByText('발자국을 기다리는 친구가 없어요')).toBeOnTheScreen();
  });
});
