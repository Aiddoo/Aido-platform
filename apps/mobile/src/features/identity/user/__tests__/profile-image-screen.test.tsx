import '@src/shared/i18n/init';
import { ok } from '@src/core/errors/result';
import { NetworkError } from '@src/shared/errors/infra-error';
import { createHttpClientStub, createTestDi, createTestQueryClient } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import ProfileImageScreen from '../../../../../app/(app)/(tabs)/(me,todos)/settings/profile-image';
import { USER_QUERY_KEYS } from '../queries/user-query-keys';
import { createUpdateProfileDto, createUser } from './user.fixtures';

const PROFILE_PATH = 'v1/auth/profile';
const CAT_COUNT = 9;

async function renderProfileImage(httpClient: ReturnType<typeof createHttpClientStub>) {
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ profileImage: 'orange_tabby' }));
  await renderScreen(<ProfileImageScreen />, {
    di: createTestDi({ ports: { httpClient, queryClient } }),
  });
}

describe('ProfileImageScreen', () => {
  it('무료 회원도 아홉 마리를 모두 고를 수 있고 지금 고양이가 골라져 있다', async () => {
    // When
    await renderProfileImage(createHttpClientStub());

    // Then
    const cats = screen.getAllByRole('radio');
    expect(cats).toHaveLength(CAT_COUNT);
    for (const cat of cats) {
      expect(cat).toBeEnabled();
    }
    expect(screen.getByRole('radio', { name: '치즈 태비' })).toBeChecked();
  });

  it('고양이를 고르기만 해서는 저장하지 않고 저장을 누르면 한 번 저장하고 돌아간다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.patch.mockResolvedValue(ok(createUpdateProfileDto({ profileImage: 'siamese' })));
    await renderProfileImage(httpClient);
    await fireEvent.press(screen.getByRole('radio', { name: '샴' }));
    const saveCountBeforePress = httpClient.patch.mock.calls.length;

    // When
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));

    // Then
    expect(saveCountBeforePress).toBe(0);
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(httpClient.patch).toHaveBeenCalledTimes(1);
    expect(httpClient.patch).toHaveBeenCalledWith(PROFILE_PATH, { profileImage: 'siamese' });
  });

  it('삭제를 누르면 고른 고양이를 지우고 돌아간다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.patch.mockResolvedValue(ok(createUpdateProfileDto({ profileImage: null })));
    await renderProfileImage(httpClient);

    // When
    await fireEvent.press(screen.getByRole('button', { name: '삭제' }));

    // Then
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(httpClient.patch).toHaveBeenCalledWith(PROFILE_PATH, { profileImage: null });
  });

  it('저장하지 못하면 알리고 고른 고양이를 둔 채 화면에 머문다', async () => {
    // Given
    const httpClient = createHttpClientStub();
    httpClient.patch.mockRejectedValue(new NetworkError());
    await renderProfileImage(httpClient);
    await fireEvent.press(screen.getByRole('radio', { name: '샴' }));

    // When
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));

    // Then
    expect(await screen.findAllByText(new NetworkError().message)).not.toHaveLength(0);
    expect(screen.getByRole('radio', { name: '샴' })).toBeChecked();
    expect(router.back).not.toHaveBeenCalled();
  });
});
