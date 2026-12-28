import '@src/shared/i18n/init';
import { i18n } from '@src/shared/i18n';
import { createClipboardGatewayStub, createTestQueryClient, createTestDi } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { createUser } from '../__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '../queries/user-query-keys';
import { ProfileHeader } from './profile-header';

async function renderProfileHeader(
  clipboard: ReturnType<typeof createClipboardGatewayStub>,
  user = createUser(),
) {
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me(), user);
  await renderScreen(<ProfileHeader />, {
    di: createTestDi({ ports: { clipboard, queryClient } }),
  });
  return queryClient;
}

describe('ProfileHeader', () => {
  const initialLanguage = i18n.language;

  afterEach(async () => {
    if (i18n.language !== initialLanguage) {
      await act(() => i18n.changeLanguage(initialLanguage));
    }
  });

  it('이름이 없으면 언어를 따라 기본 이름이 바뀌고 저장한 이름이 있으면 우선한다', async () => {
    // Given
    const user = createUser({ name: null });
    const clipboard = createClipboardGatewayStub();

    // When
    const queryClient = await renderProfileHeader(clipboard, user);

    // Then
    expect(screen.getByText(i18n.t('user:profile.defaultName'))).toBeOnTheScreen();

    // When
    await act(() => i18n.changeLanguage(initialLanguage === 'ko' ? 'en' : 'ko'));

    // Then
    expect(screen.getByText(i18n.t('user:profile.defaultName'))).toBeOnTheScreen();
    expect(queryClient.getQueryData(USER_QUERY_KEYS.me())?.name).toBeNull();

    // When
    await act(async () => {
      queryClient.setQueryData(USER_QUERY_KEYS.me(), { ...user, name: '하루' });
    });

    // Then
    expect(await screen.findByText('하루')).toBeOnTheScreen();
  });

  it('복사하면 완료를 알린다', async () => {
    // Given
    const clipboard = createClipboardGatewayStub();
    clipboard.copy.mockResolvedValue(undefined);
    await renderProfileHeader(clipboard);

    // When
    await fireEvent.press(screen.getByLabelText(i18n.t('user:profile.copyTag')));

    // Then
    expect(await screen.findAllByText(i18n.t('user:profile.tagCopied'))).not.toHaveLength(0);
  });

  it('복사에 실패하면 실패를 알린다', async () => {
    // Given
    const clipboard = createClipboardGatewayStub();
    clipboard.copy.mockRejectedValue(new Error('denied'));
    await renderProfileHeader(clipboard);

    // When
    await fireEvent.press(screen.getByLabelText(i18n.t('user:profile.copyTag')));

    // Then
    expect(await screen.findAllByText(i18n.t('user:profile.tagCopyFailed'))).not.toHaveLength(0);
    expect(screen.queryByText(i18n.t('user:profile.tagCopied'))).toBeNull();
  });
});
