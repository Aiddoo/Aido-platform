import '@src/shared/i18n/init';
import { createPreference } from '@src/features/identity/preference/__tests__/preference.fixtures';
import { PREFERENCE_QUERY_KEYS } from '@src/features/identity/preference/queries/preference-query-keys';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import {
  createAppLifecycleGatewayStub,
  createTestDi,
  createTestQueryClient,
  setupFakeTimersPerTest,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import WhatsNewScreen from '../../../../../app/(app)/whats-new/index';
import { RELEASE_2_0_0_STEPS } from '../constants/release-2-0-0.constants';
import { RELEASE_2_0_0 } from '../constants/releases.constants';

/** 다음 버튼은 연타를 한 번으로 본다(useSingleTap) */
const TAP_GUARD_MS = 600;

describe('WhatsNewScreen', () => {
  setupFakeTimersPerTest();

  it('Android에서는 위젯 단계에서 쓰던 위젯을 다시 추가해야 한다고 알린다', async () => {
    // Given
    jest.mocked(useLocalSearchParams).mockReturnValue({ releaseId: RELEASE_2_0_0.id });
    const queryClient = createTestQueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    });
    queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser());
    queryClient.setQueryData(PREFERENCE_QUERY_KEYS.current(), createPreference());
    await renderScreen(<WhatsNewScreen />, {
      di: createTestDi({
        // 앞에 있는 앱은 자정 타이머를 계속 걸어 남은 타이머가 끝나지 않는다
        ports: { queryClient, appLifecycle: createAppLifecycleGatewayStub('background') },
      }),
      withLocalDate: true,
      withOverlay: true,
    });

    // When
    for (let index = 0; index < RELEASE_2_0_0_STEPS.indexOf('widgets'); index += 1) {
      await fireEvent.press(screen.getByText('다음'));
      await act(() => jest.advanceTimersByTimeAsync(TAP_GUARD_MS));
    }

    // Then
    expect(screen.getByLabelText(/다시 추가해주세요/)).toBeOnTheScreen();
    expect(screen.queryByLabelText(/잠금 화면/)).toBeNull();
  });
});
