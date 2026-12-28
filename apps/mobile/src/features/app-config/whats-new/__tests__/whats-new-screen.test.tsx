import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import { createEntitlementSnapshotDto } from '@src/features/billing/subscription/__tests__/entitlement.fixtures';
import { createPreference } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { PREFERENCE_QUERY_KEYS } from '@src/features/identity/preference/queries/preference-query-keys';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { createMemoDto, createMemoListDto } from '@src/features/notes/memo/__tests__/memo.fixtures';
import {
  createAnalyticsStub,
  createAppLifecycleGatewayStub,
  createHttpClientStub,
  createTestDi,
  createTestQueryClient,
  getTrackedEvents,
  respondByPath,
  setupFakeTimersPerTest,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import WhatsNewScreen from '../../../../../app/(app)/whats-new/index';
import { RELEASE_1_19_0_STEPS } from '../constants/release-1-19-0.constants';
import { RELEASE_2_0_0_STEPS } from '../constants/release-2-0-0.constants';
import { RELEASE_1_19_0, RELEASE_2_0_0 } from '../constants/releases.constants';

const ACCOUNT_ID = 'user-1';
const CAMPAIGN_IDENTITY = { userId: ACCOUNT_ID, campaignId: RELEASE_2_0_0.campaignId };
/** 다음·뒤로 버튼은 연타를 한 번으로 본다(useSingleTap) */
const TAP_GUARD_MS = 600;
const HIDDEN = { includeHiddenElements: true } as const;
/** 예시 대본은 400ms 뒤에 시작한다. 가장 긴 대본이 끝난 뒤다 */
const DEMO_SCRIPT_MS = 2_000;

interface RenderWhatsNewOptions {
  memos?: ReturnType<typeof createMemoDto>[];
}

async function renderWhatsNew(
  params: Record<string, string>,
  { memos = [] }: RenderWhatsNewOptions = {},
) {
  jest.mocked(useLocalSearchParams).mockReturnValue(params);
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(
    respondByPath({
      'v1/entitlements': ok(createEntitlementSnapshotDto()),
      'v1/memos': ok(createMemoListDto(memos)),
    }),
  );
  const analytics = createAnalyticsStub();
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: ACCOUNT_ID }));
  queryClient.setQueryData(PREFERENCE_QUERY_KEYS.current(), createPreference());
  const view = await renderScreen(<WhatsNewScreen />, {
    di: createTestDi({
      ports: {
        queryClient,
        // 앞에 있는 앱은 자정 타이머를 계속 걸어 남은 타이머가 끝나지 않는다
        appLifecycle: createAppLifecycleGatewayStub('background'),
        httpClient,
        analytics,
      },
    }),
    withLocalDate: true,
    withOverlay: true,
  });

  await screen.findByText('다음');

  return {
    ...view,
    httpClient,
    analytics,
    getViewedSteps: () =>
      getTrackedEvents(analytics, 'whats_new_step_viewed').map((params) => [
        params?.step,
        params?.index,
      ]),
  };
}

async function pressNext() {
  await fireEvent.press(screen.getByText('다음'));
  await act(() => jest.advanceTimersByTimeAsync(TAP_GUARD_MS));
}

async function pressBack() {
  await fireEvent.press(screen.getByText('이전'));
  await act(() => jest.advanceTimersByTimeAsync(TAP_GUARD_MS));
}

async function pressNextTimes(count: number) {
  for (let index = 0; index < count; index += 1) {
    await pressNext();
  }
}

async function goToFinish(stepCount: number) {
  await pressNextTimes(stepCount - 1);
  await screen.findByTestId('whats-new-later');
}

describe('WhatsNewScreen', () => {
  setupFakeTimersPerTest();

  beforeEach(() => {
    jest.mocked(router.back).mockClear();
    jest.mocked(router.dismissTo).mockClear();
  });

  describe('2.0.0 소개', () => {
    it.each(['auto', 'mypage'])(
      '%s에서 열면 이 계정·캠페인을 본 것으로 남기고 캠페인 노출을 한 번 남긴다',
      async (source) => {
        // When
        const { di, analytics } = await renderWhatsNew({
          releaseId: RELEASE_2_0_0.id,
          source,
        });

        // Then
        expect(di.whatsNewRepository.hasSeen(CAMPAIGN_IDENTITY)).toBe(true);
        expect(getTrackedEvents(analytics, 'feature_hub_impression')).toEqual([
          { campaign_id: RELEASE_2_0_0.campaignId, source },
        ]);
      },
    );

    it('마지막 단계에서 나중에 하기를 누르면 완료를 한 번 남기고 닫으며 닫힘은 남기지 않는다', async () => {
      // Given
      const { analytics, unmount, di } = await renderWhatsNew({
        releaseId: RELEASE_2_0_0.id,
        source: 'auto',
      });
      await goToFinish(RELEASE_2_0_0_STEPS.length);

      // When
      await fireEvent.press(screen.getByTestId('whats-new-later'));
      await unmount();

      // Then
      expect(router.back).toHaveBeenCalledTimes(1);
      expect(getTrackedEvents(analytics, 'whats_new_completed')).toEqual([
        { release_id: RELEASE_2_0_0.id, source: 'auto' },
      ]);
      expect(getTrackedEvents(analytics, 'feature_hub_dismissed')).toEqual([]);
      expect(di.whatsNewRepository.hasSeen(CAMPAIGN_IDENTITY)).toBe(true);
    });

    it('헤더의 닫기로 닫으면 화면이 내려갈 때 닫힘을 한 번 남기고 완료는 남기지 않는다', async () => {
      // Given
      const { analytics, unmount } = await renderWhatsNew({
        releaseId: RELEASE_2_0_0.id,
        source: 'auto',
      });
      await pressNext();

      // When
      await fireEvent.press(screen.getByLabelText('닫기'));
      await unmount();

      // Then
      expect(router.back).toHaveBeenCalledTimes(1);
      expect(getTrackedEvents(analytics, 'feature_hub_dismissed')).toEqual([
        { campaign_id: RELEASE_2_0_0.campaignId, source: 'auto' },
      ]);
      expect(getTrackedEvents(analytics, 'whats_new_completed')).toEqual([]);
    });

    it('마지막 단계의 말하기 카드는 흐름을 닫고 그 화면을 열며 누름을 한 번씩 남긴다', async () => {
      // Given
      const { analytics, unmount } = await renderWhatsNew({
        releaseId: RELEASE_2_0_0.id,
        source: 'auto',
      });
      await goToFinish(RELEASE_2_0_0_STEPS.length);

      // When
      await fireEvent.press(screen.getByTestId('whats-new-quick-voice'));
      await unmount();

      // Then
      expect(router.dismissTo).toHaveBeenCalledWith(RELEASE_2_0_0.cta.href, undefined);
      expect(getTrackedEvents(analytics, 'whats_new_cta_pressed')).toEqual([
        { release_id: RELEASE_2_0_0.id, step: 'finish' },
      ]);
      expect(getTrackedEvents(analytics, 'feature_card_cta')).toEqual([
        { campaign_id: RELEASE_2_0_0.campaignId, feature: 'voice_quick', source: 'auto' },
      ]);
      expect(getTrackedEvents(analytics, 'feature_hub_dismissed')).toEqual([]);
    });

    it('다음을 누르면 단계를 차례로 넘기고 단계마다 한 번씩 남긴다', async () => {
      // Given
      const { getViewedSteps } = await renderWhatsNew({
        releaseId: RELEASE_2_0_0.id,
        source: 'auto',
      });

      // When
      await goToFinish(RELEASE_2_0_0_STEPS.length);

      // Then
      expect(getViewedSteps()).toEqual(RELEASE_2_0_0_STEPS.map((step, index) => [step, index]));
      expect(screen.getByTestId('whats-new-later')).toBeOnTheScreen();
    });

    it('뒤로 가면 앞 단계를 다시 보이고 다시 넘겨도 단계를 다시 세지 않는다', async () => {
      // Given
      const { getViewedSteps } = await renderWhatsNew({
        releaseId: RELEASE_2_0_0.id,
        source: 'auto',
      });
      await pressNext();

      // When
      await pressBack();

      // Then
      expect(screen.getByText('아이두가 새로워졌어요')).toBeOnTheScreen();
      await pressNext();
      expect(getViewedSteps()).toEqual([
        [RELEASE_2_0_0_STEPS[0], 0],
        [RELEASE_2_0_0_STEPS[1], 1],
      ]);
    });

    it('예시 장면의 가져오기를 눌러도 할 일을 옮기지 않는다', async () => {
      // Given
      const { httpClient } = await renderWhatsNew({
        releaseId: RELEASE_2_0_0.id,
        source: 'auto',
      });
      await pressNextTimes(RELEASE_2_0_0_STEPS.indexOf('carryOver'));
      await act(() => jest.advanceTimersByTimeAsync(DEMO_SCRIPT_MS));

      // When
      await fireEvent.press(screen.getByTestId('todo-carry-over-move', HIDDEN));

      // Then
      expect(httpClient.post).not.toHaveBeenCalled();
      expect(httpClient.patch).not.toHaveBeenCalled();
    });

    it('iPhone에서는 쓰던 위젯이 그대로 남아 다시 추가하라고 하지 않는다', async () => {
      // Given
      await renderWhatsNew({ releaseId: RELEASE_2_0_0.id, source: 'auto' });

      // When
      await pressNextTimes(RELEASE_2_0_0_STEPS.indexOf('widgets'));

      // Then
      expect(screen.getByText('홈 화면에서 바로 보세요')).toBeOnTheScreen();
      expect(screen.queryByText(/다시 추가해주세요/)).toBeNull();
    });

    it.each([
      ['메모를 쓰던 계정에는 메모가 어떻게 되는지 한 줄로 알린다', [createMemoDto()], 1],
      ['메모가 없는 계정에는 메모 이야기를 하지 않는다', [], 0],
    ])('%s', async (_label, memos, noteCount) => {
      // Given
      await renderWhatsNew({ releaseId: RELEASE_2_0_0.id, source: 'auto' }, { memos });

      // When
      await goToFinish(RELEASE_2_0_0_STEPS.length);

      // Then
      expect(screen.queryAllByText(/^메모 탭은 없어졌어요/)).toHaveLength(noteCount);
    });
  });

  describe('1.19.0 소개(캠페인이 끝나 목록에서만 여는 지난 소개)', () => {
    it('열어도 본 기록과 캠페인 지표를 남기지 않고 단계 지표만 남긴다', async () => {
      // When
      const { analytics, getViewedSteps, unmount } = await renderWhatsNew({
        releaseId: RELEASE_1_19_0.id,
        source: 'mypage',
      });
      await pressNext();
      await unmount();

      // Then
      expect(getViewedSteps()).toEqual([
        ['titleSchedule', 0],
        ['subTodos', 1],
      ]);
      expect(getTrackedEvents(analytics, 'feature_hub_impression')).toEqual([]);
      expect(getTrackedEvents(analytics, 'feature_hub_dismissed')).toEqual([]);
    });

    it('마무리의 할 일 만들기 카드는 그 화면을 열고 캠페인 귀속 없이 누름만 남긴다', async () => {
      // Given
      const { analytics, unmount } = await renderWhatsNew({
        releaseId: RELEASE_1_19_0.id,
        source: 'mypage',
      });
      await goToFinish(RELEASE_1_19_0_STEPS.length);

      // When
      await fireEvent.press(screen.getByTestId('whats-new-add-todo'));
      await unmount();

      // Then
      expect(router.dismissTo).toHaveBeenCalledWith(RELEASE_1_19_0.cta.href, undefined);
      expect(getTrackedEvents(analytics, 'whats_new_cta_pressed')).toEqual([
        { release_id: RELEASE_1_19_0.id, step: 'finish' },
      ]);
      expect(getTrackedEvents(analytics, 'feature_card_cta')).toEqual([]);
    });

    it('예시 장면은 대본이 끝나면 제목에 쓴 날짜와 시각이 칩에 채워진 모습을 보인다', async () => {
      // Given
      await renderWhatsNew({ releaseId: RELEASE_1_19_0.id, source: 'auto' });
      // 예시 장면은 읽기 도구에서 숨겨 숨은 요소까지 찾는다
      expect(screen.getByLabelText('오늘', HIDDEN)).toBeOnTheScreen();

      // When
      await act(() => jest.advanceTimersByTimeAsync(DEMO_SCRIPT_MS));

      // Then
      expect(screen.getByLabelText('내일', HIDDEN)).toBeOnTheScreen();
      expect(screen.getByLabelText('오후 3:00', HIDDEN)).toBeOnTheScreen();
      expect(screen.queryByLabelText('오늘', HIDDEN)).toBeNull();
    });

    it('예시 장면을 끝까지 넘겨 눌러 보아도 서버를 부르지 않는다', async () => {
      // Given
      const { httpClient } = await renderWhatsNew({
        releaseId: RELEASE_1_19_0.id,
        source: 'mypage',
      });

      // When
      await pressNext();
      await act(() => jest.advanceTimersByTimeAsync(DEMO_SCRIPT_MS));
      await fireEvent.press(screen.getByText('숙소 예약하기', HIDDEN));
      await pressNext();
      await act(() => jest.advanceTimersByTimeAsync(DEMO_SCRIPT_MS));
      await fireEvent.press(screen.getByText('주간 회의 준비', HIDDEN));
      await pressNext();
      await act(() => jest.advanceTimersByTimeAsync(DEMO_SCRIPT_MS));
      await fireEvent.press(screen.getByText('되돌리기', HIDDEN));

      // Then
      expect(httpClient.get).not.toHaveBeenCalled();
      expect(httpClient.post).not.toHaveBeenCalled();
      expect(httpClient.patch).not.toHaveBeenCalled();
      expect(httpClient.delete).not.toHaveBeenCalled();
    });
  });
});
