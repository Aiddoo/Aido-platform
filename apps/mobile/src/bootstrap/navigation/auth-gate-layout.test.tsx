import { ok } from '@src/core/errors/result';
import type { AuthStatus } from '@src/core/session/auth-status';
import { createAuthSessionStoreStub } from '@src/features/identity/auth/__tests__/create-auth-session-store-stub';
import { createCurrentUserDto } from '@src/features/identity/user/__tests__/user.fixtures';
import { useOpenSelectedTodoWhenCompact } from '@src/features/planning/todo/hooks/use-open-selected-todo-when-compact';
import { useTrackView } from '@src/shared/analytics';
import { openEntryHref } from '@src/shared/navigation/open-entry-href';
import type { ScreenName } from '@src/shared/utils/to-screen-name';
import {
  createAnalyticsStub,
  createHttpClientStub,
  createTestDi,
  stubInitialUrl,
} from '@src/testing/core';
import { renderAppRoute } from '@src/testing/render-route-hook';
import * as ExpoLinking from 'expo-linking';
import { router, Stack } from 'expo-router';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';
import * as SplashScreen from 'expo-splash-screen';
import { Dimensions, Pressable, Text, View } from 'react-native';

import OAuthCallbackScreen from '../../../app/auth/[provider]';
import RootIndex from '../../../app/index';
import { AuthGateLayout } from './auth-gate-layout';
import { clearColdStartPath, rememberColdStartLink } from './cold-start-link';

// renderRouter는 실제 라우터로 URL·이동을 검증하므로 jest.setup의 전역 mock을 끈다
jest.unmock('expo-router');

let mockAuthSessionStore = createAuthSessionStoreStub('loading');

/** 화면이 마운트될 때 보기를 한 번 센다. 화면 진입 이벤트 자리에 이벤트 하나를 빌려 쓴다 */
function useMountedView(screenName: ScreenName) {
  useTrackView({
    key: 'mounted',
    event: ['view_tab_changed', { screen_name: screenName, view: 'all' }],
  });
}

function LoginScreen() {
  return (
    <Pressable testID="login" onPress={() => mockAuthSessionStore.setStatus('authenticated')}>
      <Text>Login</Text>
    </Pressable>
  );
}

/** 로그인 첫 화면 위에 쌓인 인증 화면(가입·이메일 로그인). 누르면 그 화면에서 인증을 마친다 */
function StackedAuthScreen({ testID }: { testID: string }) {
  return (
    <Pressable testID={testID} onPress={() => mockAuthSessionStore.setStatus('authenticated')}>
      <Text>{testID}</Text>
    </Pressable>
  );
}

function FeedScreen() {
  useMountedView('/feed');
  useOpenSelectedTodoWhenCompact();

  return (
    <Pressable testID="feed" onPress={() => mockAuthSessionStore.setStatus('unauthenticated')}>
      <Text>Feed</Text>
    </Pressable>
  );
}

function LoadingScreen() {
  return (
    <View>
      <Pressable
        testID="boot-authenticated"
        onPress={() => mockAuthSessionStore.setStatus('authenticated')}
      >
        <Text>Restore session</Text>
      </Pressable>
      <Pressable
        testID="boot-unauthenticated"
        onPress={() => mockAuthSessionStore.setStatus('unauthenticated')}
      >
        <Text>No session</Text>
      </Pressable>
    </View>
  );
}

function TodoDetailScreen() {
  useMountedView('/todo/[todoId]');

  return <Text testID="todo-detail">Todo details</Text>;
}

function TodoActionsSheet() {
  useMountedView('/todo/[todoId]/actions');

  return null;
}

/** 다음 프레임이 지나기에 넉넉하고, 로그인 첫 화면을 기다리는 상한(3초)보다는 짧은 시간 */
const NEXT_FRAME_MS = 100;
/** 첫 화면을 기다리는 상한(3초)을 지난 시간 */
const SPLASH_HOLD_OVER_MS = 3100;

interface RenderAuthRoutesOptions {
  /** 첫 화면으로 보내는 입구. 아직 떠나지 않은 모습을 보려면 빈 화면을 넣는다 */
  index?: typeof RootIndex;
}

async function renderAuthRoutes(
  initialStatus: AuthStatus,
  initialUrl = '/',
  { index = RootIndex }: RenderAuthRoutesOptions = {},
) {
  mockAuthSessionStore = createAuthSessionStoreStub(initialStatus);
  const httpClient = createHttpClientStub();
  httpClient.get.mockImplementation(async () => ok(createCurrentUserDto()));
  const analytics = createAnalyticsStub();
  const di = createTestDi({
    ports: { httpClient, analytics },
    seeds: { authSessionStore: mockAuthSessionStore },
  });

  const route = await renderAppRoute(
    {
      _layout: AuthGateLayout,
      index,
      loading: LoadingScreen,
      'auth/[provider]': OAuthCallbackScreen,
      'invite/index': () => <Text>Invite</Text>,
      '(auth)/_layout': () => <Stack screenOptions={{ animation: 'none' }} />,
      '(auth)/login': LoginScreen,
      '(auth)/sign-up': () => <StackedAuthScreen testID="sign-up" />,
      '(auth)/email-login': () => <StackedAuthScreen testID="email-login" />,
      '(app)/_layout': {
        default: () => <Stack screenOptions={{ animation: 'none' }} />,
        unstable_settings: { anchor: '(tabs)' },
      },
      '(app)/(tabs)/_layout': () => <Stack screenOptions={{ animation: 'none' }} />,
      '(app)/(tabs)/(todos)/feed/index': FeedScreen,
      '(app)/todo/[todoId]/index': TodoDetailScreen,
      '(app)/todo/[todoId]/actions': TodoActionsSheet,
    },
    { url: initialUrl, di, withLocalDate: true },
  );
  const screenViews = () => analytics.screenViews;
  // Firebase는 이벤트에 직전 screen_view의 화면 이름을 붙인다
  const timeline = () =>
    analytics.entries.map((entry) => {
      if (entry.kind === 'screen') {
        return `screen ${entry.name}`;
      }
      const [name, params] = entry.parameters;
      return name === 'view_tab_changed' ? `view ${params.screen_name}` : name;
    });
  return {
    route,
    errorReporter: di.errorReporter,
    queryClient: di.queryClient,
    screenViews,
    timeline,
  };
}

/** 루트 Stack에 쌓인 화면의 전환. 안쪽 Stack의 화면은 빼고 읽는다 */
function rootStackAnimations() {
  const [rootStack] = screen.container.queryAll(({ type }) => type === 'RNSScreenStack');
  return rootStack?.children.map((child) =>
    typeof child === 'string' ? child : child.props.stackAnimation,
  );
}

describe('root 인증 route 전환', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    stubInitialUrl();
    jest.mocked(ExpoLinking.useLinkingURL).mockReturnValue(null);
  });

  afterEach(() => {
    clearColdStartPath();
    jest.restoreAllMocks();
  });
  it.each(['loading', 'locked'] as const)(
    '%s 상태에서 복원 전에는 loading을 유지한다',
    async (status) => {
      // When
      const { route } = await renderAuthRoutes(status);

      // Then
      expect(route.getPathname()).toBe('/loading');
      expect(screen.queryByTestId('login')).toBeNull();
      expect(screen.queryByTestId('feed')).toBeNull();
    },
  );

  it('세션 없는 부팅은 login으로 이동한다', async () => {
    // Given
    const { route } = await renderAuthRoutes('loading');

    // When
    await fireEvent.press(screen.getByTestId('boot-unauthenticated'));

    // Then
    expect(route.getPathname()).toBe('/login');
  });

  it('입구를 떠날 때는 전환이 없고, 첫 화면을 떠날 때는 페이드한다', async () => {
    // Given
    await renderAuthRoutes('loading');
    expect(rootStackAnimations()).toEqual(['none']);

    // When
    await fireEvent.press(screen.getByTestId('boot-unauthenticated'));

    // Then
    expect(rootStackAnimations()).toEqual(['fade']);
  });

  it('세션 복원은 index가 없는 탭 그룹의 feed로 이동한다', async () => {
    // Given
    const { route } = await renderAuthRoutes('loading');

    // When
    await fireEvent.press(screen.getByTestId('boot-authenticated'));

    // Then
    expect(route.getPathname()).toBe('/feed');
    expect(screen.getByTestId('feed')).toBeTruthy();
  });

  it('로그인 후 feed, 로그아웃 후 login으로 이동한다', async () => {
    // Given
    const { route } = await renderAuthRoutes('unauthenticated');

    // When
    await fireEvent.press(screen.getByTestId('login'));

    // Then
    expect(route.getPathname()).toBe('/feed');

    // When
    await fireEvent.press(screen.getByTestId('feed'));

    // Then
    expect(route.getPathname()).toBe('/login');
  });

  it('인증된 재실행의 root는 feed로 이동한다', async () => {
    // When
    const { route } = await renderAuthRoutes('authenticated');

    // Then
    expect(route.getPathname()).toBe('/feed');
  });

  it('미인증 사용자의 private URL은 login으로 이동한다', async () => {
    // When
    const { route } = await renderAuthRoutes('unauthenticated', '/feed');

    // Then
    expect(route.getPathname()).toBe('/login');
  });

  it('위젯의 초기 할 일 링크를 세션 복원과 인증 영역 마운트 뒤 복원한다', async () => {
    // Given
    stubInitialUrl('aido-dev://todo/8');
    jest.mocked(ExpoLinking.useLinkingURL).mockReturnValue('aido-dev://todo/8');
    const { route, errorReporter } = await renderAuthRoutes('loading', '/todo/8');
    expect(route.getPathname()).toBe('/loading');

    // When
    await fireEvent.press(screen.getByTestId('boot-authenticated'));

    // Then
    expect(await screen.findByTestId('todo-detail')).toBeTruthy();
    expect(route.getPathname()).toBe('/todo/8');
    expect(errorReporter.addBreadcrumb).toHaveBeenCalledWith({
      category: 'widget',
      message: 'initial widget destination restored',
    });
  });

  it('인증 복원 중 받은 최신 위젯 링크가 이전 초기 링크보다 우선한다', async () => {
    // Given
    jest.mocked(ExpoLinking.useLinkingURL).mockReturnValue('aido-dev://feed?date=today');
    const { route } = await renderAuthRoutes('loading');

    // When
    jest.mocked(ExpoLinking.useLinkingURL).mockReturnValue('aido-dev://todo/9');
    await fireEvent.press(screen.getByTestId('boot-authenticated'));

    // Then
    await waitFor(() => expect(route.getPathname()).toBe('/todo/9'));
  });

  it('종료된 앱의 상세 링크에서 뒤로가면 피드로 돌아가고 상세가 다시 열리지 않는다', async () => {
    // Given
    jest.mocked(ExpoLinking.useLinkingURL).mockReturnValue('aido-dev://todo/8');
    const { route } = await renderAuthRoutes('loading', '/todo/8');
    await fireEvent.press(screen.getByTestId('boot-authenticated'));
    await waitFor(() => expect(route.getPathname()).toBe('/todo/8'));

    // When
    await act(() => router.back());

    // Then
    await waitFor(() => expect(route.getPathname()).toBe('/feed'));
  });

  it('미인증으로 확정된 초기 링크는 이후 로그인에 다시 적용하지 않는다', async () => {
    // Given
    jest.mocked(ExpoLinking.useLinkingURL).mockReturnValue('aido-dev://todo/8');
    const { route } = await renderAuthRoutes('unauthenticated', '/todo/8');

    // When
    await fireEvent.press(screen.getByTestId('login'));

    // Then
    await waitFor(() => expect(route.getPathname()).toBe('/feed'));
  });

  describe('스플래시', () => {
    it('로그인 첫 화면으로 가면 그 화면이 준비될 때까지 내리지 않는다', async () => {
      // Given
      const { route } = await renderAuthRoutes('loading');

      // When
      await fireEvent.press(screen.getByTestId('boot-unauthenticated'));
      // renderRouter가 fake timer를 켜 두어 프레임은 시계를 밀어야 온다
      await act(() => jest.advanceTimersByTimeAsync(NEXT_FRAME_MS));

      // Then
      expect(route.getPathname()).toBe('/login');
      expect(SplashScreen.hide).not.toHaveBeenCalled();
    });

    it.each(['/invite', '/sign-up'])(
      '로그인하지 않고 %s로 바로 열면 다음 프레임에 내린다',
      async (url) => {
        // When
        await renderAuthRoutes('unauthenticated', url);

        // Then
        await waitFor(() => expect(SplashScreen.hide).toHaveBeenCalled());
      },
    );

    it('로그인한 사람도 입구를 떠나기 전에는 내리지 않고, 끝내 떠나지 못하면 상한 뒤 내린다', async () => {
      // Given
      const { route } = await renderAuthRoutes('authenticated', '/', { index: () => null });
      expect(route.getPathname()).toBe('/');

      // When
      await act(() => jest.advanceTimersByTimeAsync(NEXT_FRAME_MS));

      // Then
      expect(SplashScreen.hide).not.toHaveBeenCalled();

      // When
      await act(() => jest.advanceTimersByTimeAsync(SPLASH_HOLD_OVER_MS));

      // Then
      expect(SplashScreen.hide).toHaveBeenCalled();
    });

    it('로그인한 사람의 첫 화면이 정해지면 다음 프레임에 내린다', async () => {
      // Given
      await renderAuthRoutes('loading');

      // When
      await fireEvent.press(screen.getByTestId('boot-authenticated'));

      // Then
      await waitFor(() => expect(SplashScreen.hide).toHaveBeenCalled());
    });
  });

  describe('화면 조회', () => {
    it('콜드 스타트는 스플래시 뒤 입구 화면을 세지 않고 첫 화면만 센다', async () => {
      // Given
      const { route, screenViews } = await renderAuthRoutes('loading');

      // When
      await fireEvent.press(screen.getByTestId('boot-authenticated'));

      // Then
      expect(route.getPathname()).toBe('/feed');
      expect(screenViews()).toEqual(['/feed']);
    });

    it('로그인과 로그아웃은 Index를 거쳐도 도착한 화면만 센다', async () => {
      // Given
      const { screenViews } = await renderAuthRoutes('unauthenticated');

      // When
      await fireEvent.press(screen.getByTestId('login'));
      await fireEvent.press(screen.getByTestId('feed'));

      // Then
      expect(screenViews()).toEqual(['/login', '/feed', '/login']);
    });

    it.each(['sign-up', 'email-login'] as const)(
      '로그인 화면 위 %s에서 인증을 마치면 거치지 않은 로그인 화면을 세지 않는다',
      async (authScreen) => {
        // Given
        const { route, screenViews } = await renderAuthRoutes('unauthenticated');
        await act(() => router.push(`/${authScreen}`));

        // When
        await fireEvent.press(screen.getByTestId(authScreen));

        // Then
        await waitFor(() => expect(route.getPathname()).toBe('/feed'));
        expect(screenViews()).toEqual(['/login', `/${authScreen}`, '/feed']);
      },
    );

    it('피드가 아닌 화면에서 로그아웃하면 거치지 않은 피드를 세지 않는다', async () => {
      // Given
      const { route, screenViews } = await renderAuthRoutes('authenticated');
      await waitFor(() => expect(route.getPathname()).toBe('/feed'));
      await act(() => router.push({ pathname: '/todo/[todoId]', params: { todoId: 1 } }));

      // When
      await act(() => mockAuthSessionStore.setStatus('unauthenticated'));

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/login'));
      expect(screenViews()).toEqual(['/feed', '/todo/[todoId]', '/login']);
    });

    it('미인증 사용자의 private URL은 막힌 화면을 세지 않고 로그인만 센다', async () => {
      // When
      const { route, screenViews } = await renderAuthRoutes('unauthenticated', '/todo/8');

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/login'));
      expect(screenViews()).toEqual(['/login']);
    });

    it('세션 복원을 기다리는 상세 링크는 막힌 동안 세지 않고 복원 뒤 상세를 한 번 센다', async () => {
      // Given
      rememberColdStartLink('/todo/8', 'aido-dev');
      const { route, screenViews } = await renderAuthRoutes('loading', '/todo/8');

      // Then
      expect(route.getPathname()).toBe('/loading');
      expect(screenViews()).toEqual([]);

      // When
      await fireEvent.press(screen.getByTestId('boot-authenticated'));

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/todo/8'));
      expect(screenViews()).toEqual(['/todo/[todoId]']);
    });

    it('Android OAuth 콜백 route는 세지 않는다', async () => {
      // When
      const { route, screenViews } = await renderAuthRoutes('authenticated', '/auth/google');

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/feed'));
      expect(screenViews()).toEqual(['/feed']);
    });
  });

  describe('보기 추적', () => {
    async function renderFeed() {
      const rendered = await renderAuthRoutes('authenticated');
      await waitFor(() => expect(rendered.route.getPathname()).toBe('/feed'));
      return rendered;
    }

    it('상세에 갔다 돌아오면 피드를 다시 세고 피드 마운트 보기는 다시 세지 않는다', async () => {
      // Given
      const { timeline } = await renderFeed();

      // When
      await act(() => router.push({ pathname: '/todo/[todoId]', params: { todoId: 1 } }));
      await act(() => router.back());

      // Then
      expect(timeline()).toEqual([
        'screen /feed',
        'view /feed',
        'screen /todo/[todoId]',
        'view /todo/[todoId]',
        'screen /feed',
      ]);
    });

    it('시트 route는 열 때마다 시트 조회 뒤 시트 보기를 한 번 세고 닫으면 아래 화면을 센다', async () => {
      // Given
      const { timeline } = await renderFeed();
      const openSheet = () =>
        act(() => router.push({ pathname: '/todo/[todoId]/actions', params: { todoId: 1 } }));

      // When
      await openSheet();
      await act(() => router.back());
      await openSheet();

      // Then
      expect(timeline().slice(2)).toEqual([
        'screen /todo/[todoId]/actions',
        'view /todo/[todoId]/actions',
        'screen /feed',
        'screen /todo/[todoId]/actions',
        'view /todo/[todoId]/actions',
      ]);
    });

    it('query만 바뀌면 화면을 다시 세지 않는다', async () => {
      // Given
      const { screenViews } = await renderFeed();

      // When
      await act(() => router.setParams({ date: '2026-11-12' }));

      // Then
      expect(screenViews()).toEqual(['/feed']);
    });
  });

  describe('넓은 화면 칸의 상세', () => {
    const window = Dimensions.get('window');
    const screenSize = Dimensions.get('screen');
    const setWindowWidth = (width: number) =>
      Dimensions.set({ window: { ...window, width }, screen: screenSize });

    beforeEach(() => {
      setWindowWidth(1024);
    });

    afterEach(() => {
      Dimensions.set({ window, screen: screenSize });
    });

    async function renderWideFeed() {
      const rendered = await renderAuthRoutes('authenticated');
      await waitFor(() => expect(rendered.route.getPathname()).toBe('/feed'));
      return rendered;
    }

    it('피드가 열 수 없는 할 일 번호는 상세 조회로 집계하지 않는다', async () => {
      // Given
      const { screenViews } = await renderWideFeed();

      // When
      await act(() => router.setParams({ todoId: '0' }));
      await act(() => router.setParams({ todoId: 'bad' }));
      await act(() => router.setParams({ todoId: '8' }));

      // Then
      expect(screenViews()).toEqual(['/feed', '/todo/[todoId]']);
    });

    it('칸에서 고른 상세를 좁은 화면의 상세 이름으로 세고, 칸을 닫거나 query만 바꾸면 세지 않는다', async () => {
      // Given
      const { screenViews } = await renderWideFeed();

      // When
      await act(() => router.setParams({ todoId: '8' }));
      await act(() => router.setParams({ date: '2026-11-12' }));
      await act(() => router.setParams({ todoId: '9' }));
      await act(() => router.setParams({ todoId: undefined }));

      // Then
      expect(screenViews()).toEqual(['/feed', '/todo/[todoId]', '/todo/[todoId]']);
    });

    it('상세 링크로 연 앱에서 위젯으로 피드에 오면 앞 화면 param이 남아도 칸에 없는 상세를 세지 않는다', async () => {
      // Given
      const { route, screenViews } = await renderAuthRoutes('authenticated', '/todo/3');
      await waitFor(() => expect(route.getPathname()).toBe('/todo/3'));

      // When
      await act(() => openEntryHref('/feed?date=today'));
      await act(() => router.push({ pathname: '/todo/[todoId]/actions', params: { todoId: 5 } }));
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
      expect(screenViews()).toEqual(['/todo/[todoId]', '/feed', '/todo/[todoId]/actions', '/feed']);

      // When
      await act(() => router.setParams({ todoId: '8' }));
      await act(() => router.setParams({ date: '2026-11-12' }));

      // Then
      expect(screenViews().slice(4)).toEqual(['/todo/[todoId]']);
    });

    it('시트 뒤에서 접으면 시트를 닫을 때까지 선택한 할 일을 열지 않는다', async () => {
      // Given
      const { route } = await renderWideFeed();
      await act(() => router.setParams({ todoId: '8' }));
      await act(() => router.push({ pathname: '/todo/[todoId]/actions', params: { todoId: 8 } }));

      // When
      await act(() => setWindowWidth(390));

      // Then
      expect(route.getPathname()).toBe('/todo/8/actions');

      // When
      await act(() => router.back());

      // Then
      await waitFor(() => expect(route.getPathname()).toBe('/todo/8'));
    });

    it('칸에 상세를 연 채 접으면 상세 화면으로 넘겨도 다시 세지 않고 뒤로 가면 목록을 센다', async () => {
      // Given
      const { route, screenViews } = await renderWideFeed();
      await act(() => router.setParams({ todoId: '8' }));

      // When
      await act(() => setWindowWidth(390));
      await waitFor(() => expect(route.getPathname()).toBe('/todo/8'));
      await act(() => router.back());

      // Then
      expect(screenViews()).toEqual(['/feed', '/todo/[todoId]', '/feed']);
    });
  });
});
