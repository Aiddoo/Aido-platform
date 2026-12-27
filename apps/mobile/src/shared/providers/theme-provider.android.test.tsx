import { themeModeStoredValue } from '@src/shared/preferences/schemas/theme-mode-storage.schema';
import type { ThemeMode } from '@src/shared/preferences/theme-mode.preference';
import { writeStoredValue } from '@src/shared/storage/define-stored-value';
import { createAppIconGatewayStub, createMemoryObservableSyncStorage } from '@src/testing/core';
import { act, render, screen } from '@testing-library/react-native';
import { Appearance, Text } from 'react-native';
import { Uniwind, useUniwind } from 'uniwind';

import { ThemeProvider, useAppTheme } from './theme-provider';

function ShownTheme() {
  const { theme } = useUniwind();
  const { resolvedTheme } = useAppTheme();
  return <Text>{`화면 ${theme}, 상태 바 ${resolvedTheme}`}</Text>;
}

async function renderTheme({
  mode,
  isMainActivityDisabled,
}: {
  mode: ThemeMode;
  isMainActivityDisabled: boolean;
}) {
  const setNativeColorScheme = jest
    .spyOn(Appearance, 'setColorScheme')
    .mockImplementation(() => undefined);
  const syncStorage = createMemoryObservableSyncStorage();
  writeStoredValue(syncStorage, themeModeStoredValue, mode);
  const appIcon = createAppIconGatewayStub();
  appIcon.isMainActivityDisabled.mockReturnValue(isMainActivityDisabled);
  await render(
    <ThemeProvider syncStorage={syncStorage} appIcon={appIcon}>
      <ShownTheme />
    </ThemeProvider>,
  );
  return { setNativeColorScheme, syncStorage, appIcon };
}

describe('ThemeProvider (Android)', () => {
  // Uniwind의 테마는 모듈 상태라 다음 테스트에 남는다
  afterEach(() => {
    jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
    Uniwind.setTheme('system');
  });

  it('다른 아이콘이 켜져 있으면 네이티브 모드를 부르지 않고 고른 모드의 색을 보인다', async () => {
    // Given
    const { setNativeColorScheme, syncStorage } = await renderTheme({
      mode: 'dark',
      isMainActivityDisabled: true,
    });
    expect(screen.getByText('화면 dark, 상태 바 dark')).toBeOnTheScreen();

    // When
    await act(async () => writeStoredValue(syncStorage, themeModeStoredValue, 'light'));

    // Then
    expect(screen.getByText('화면 light, 상태 바 light')).toBeOnTheScreen();
    expect(setNativeColorScheme).not.toHaveBeenCalled();
  });

  it('기본 아이콘이면 고른 모드를 네이티브에도 알린다', async () => {
    // When
    const { setNativeColorScheme } = await renderTheme({
      mode: 'dark',
      isMainActivityDisabled: false,
    });

    // Then
    expect(screen.getByText('화면 dark, 상태 바 dark')).toBeOnTheScreen();
    expect(setNativeColorScheme.mock.calls).toEqual([['dark']]);
  });

  it('다크로 쓰던 중 아이콘을 바꾸면 색은 두고 네이티브만 기기 모드로 돌린다', async () => {
    // Given
    const { setNativeColorScheme, appIcon } = await renderTheme({
      mode: 'dark',
      isMainActivityDisabled: false,
    });

    // When
    appIcon.isMainActivityDisabled.mockReturnValue(true);
    await act(async () => {
      for (const [notify] of appIcon.subscribeMainActivityState.mock.calls) {
        notify();
      }
    });

    // Then
    expect(screen.getByText('화면 dark, 상태 바 dark')).toBeOnTheScreen();
    expect(setNativeColorScheme).toHaveBeenLastCalledWith('auto');
  });
});
