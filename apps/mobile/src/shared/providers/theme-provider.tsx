import type { AppIconGateway } from '@src/core/ports/app-icon-gateway';
import type { ObservableSyncStorage } from '@src/core/ports/observable-sync-storage';
import { deviceSyncStorage } from '@src/shared/infra/storage/device-sync-storage';
import { themeModeStoredValue } from '@src/shared/preferences/schemas/theme-mode-storage.schema';
import type { ThemeMode } from '@src/shared/preferences/theme-mode.preference';
import { useStoredValueIn } from '@src/shared/storage/use-stored-value';
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import {
  createContext,
  type PropsWithChildren,
  use,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { match } from 'ts-pattern';
import { ScopedTheme, Uniwind, useResolveClassNames } from 'uniwind';

type ResolvedTheme = 'light' | 'dark';

interface ThemeProviderProps extends PropsWithChildren {
  appIcon: Pick<AppIconGateway, 'isMainActivityDisabled' | 'subscribeMainActivityState'>;
  syncStorage?: ObservableSyncStorage;
}

interface ThemeContextValue {
  mode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({
  children,
  appIcon,
  syncStorage = deviceSyncStorage,
}: ThemeProviderProps) {
  const systemColorScheme = useColorScheme();
  const [mode, setMode] = useStoredValueIn(syncStorage, themeModeStoredValue);
  const isMainActivityDisabled = useSyncExternalStore(
    appIcon.subscribeMainActivityState,
    appIcon.isMainActivityDisabled,
  );
  // 처음 값으로 고정한다. 중간에 감싸거나 벗기면 화면 전체가 다시 마운트된다
  const [isThemeScoped] = useState(isMainActivityDisabled);

  // `useUniwind().theme`은 아래 effect의 `setTheme` 뒤에야 바뀌어 모드를 바꾼 렌더·첫 실행 렌더에 앞 값이다.
  // 내비게이션 테마·상태 바는 저장된 모드에서 같은 렌더에 바로 정한다(design.md 테마 값의 원천)
  const resolvedTheme = match<ThemeMode, ResolvedTheme>(mode)
    .with('system', () => (systemColorScheme === 'dark' ? 'dark' : 'light'))
    .with('light', 'dark', (explicitMode) => explicitMode)
    .exhaustive();

  useEffect(() => {
    // `setTheme`은 네이티브 야간 모드도 바꾼다. MainActivity가 꺼진 채 바꾸면 Activity가 끝없이 다시 만들어진다
    if (isThemeScoped) {
      return;
    }
    Uniwind.setTheme(mode);
    if (isMainActivityDisabled) {
      // 쓰는 중에 아이콘을 바꿨다. 색은 두고 네이티브만 기기 모드로 돌려, 다음에 열리는 Activity가 다시 만들어지지 않게 한다
      Appearance.setColorScheme('auto');
    }
  }, [mode, isThemeScoped, isMainActivityDisabled]);

  const value = { mode, resolvedTheme, setMode };
  const content = <NavigationTheme resolvedTheme={resolvedTheme}>{children}</NavigationTheme>;

  return (
    <ThemeContext value={value}>
      {isThemeScoped ? <ScopedTheme theme={resolvedTheme}>{content}</ScopedTheme> : content}
    </ThemeContext>
  );
}

interface NavigationThemeProps extends PropsWithChildren {
  resolvedTheme: ResolvedTheme;
}

function NavigationTheme({ children, resolvedTheme }: NavigationThemeProps) {
  const { backgroundColor } = useResolveClassNames('bg-background');
  const baseTheme = resolvedTheme === 'dark' ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      background:
        typeof backgroundColor === 'string' ? backgroundColor : baseTheme.colors.background,
    },
  };

  return <NavigationThemeProvider value={navigationTheme}>{children}</NavigationThemeProvider>;
}

export function useAppTheme(): ThemeContextValue {
  const context = use(ThemeContext);

  if (!context) {
    throw new Error('useAppTheme must be used within ThemeProvider');
  }

  return context;
}
