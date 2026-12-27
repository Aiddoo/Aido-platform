import '@src/shared/i18n/init';
import { createTestDi } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { screen } from '@testing-library/react-native';

import LoginScreen from '../../../../../app/(auth)/login';
import { createAuthSessionStoreStub } from './create-auth-session-store-stub';

describe('LoginScreen', () => {
  it('Android에는 Apple 버튼 없이 나머지 세 곳만 같은 순서로 보인다', async () => {
    // Given
    const di = createTestDi({
      seeds: { authSessionStore: createAuthSessionStoreStub('unauthenticated') },
    });

    // When
    await renderScreen(<LoginScreen />, { di, withOverlay: true });

    // Then
    const buttons = screen.getAllByRole('button', { name: /로 계속하기$/ });
    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toBe(screen.getByRole('button', { name: '카카오로 계속하기' }));
    expect(buttons[1]).toBe(screen.getByRole('button', { name: 'Google로 계속하기' }));
    expect(buttons[2]).toBe(screen.getByRole('button', { name: '네이버로 계속하기' }));
  });
});
