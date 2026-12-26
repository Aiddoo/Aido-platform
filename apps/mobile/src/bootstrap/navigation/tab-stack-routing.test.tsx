import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { useOpenSubscriptionInquiry } from '@src/features/billing/subscription/hooks/use-open-subscription-inquiry';
import { useOpenMyInvite } from '@src/features/social/invite/hooks/use-open-my-invite';
import { ENV } from '@src/shared/config/env';
import { dismissToTab, openEntryHref } from '@src/shared/navigation/open-entry-href';
import { useBindSelectedTabPath } from '@src/shared/navigation/selected-tab-path';
import { QueryErrorActions } from '@src/shared/ui';
import { useSheetRoute } from '@src/shared/ui/bottom-sheet/use-sheet-route';
import { stubWindowDimensions } from '@src/testing/core';
import { renderAppRoute } from '@src/testing/render-route-hook';
import { router, Stack } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { Pressable, Text } from 'react-native';

import * as MyPageTabLayout from '../../../app/(app)/(tabs)/(me)/_layout';
import * as FeedTabLayout from '../../../app/(app)/(tabs)/(todos)/_layout';
import { unstable_settings as tabsSettings } from '../../../app/(app)/(tabs)/_layout';
import * as NativeIntent from '../../../app/+native-intent';
import { clearColdStartPath } from './cold-start-link';

// 실제 라우터로 URL·탭·뒤로 가기 목적지를 검증하므로 jest.setup의 전역 mock을 끈다
jest.unmock('expo-router');

type SystemUrlListener = (event: { url: string }) => void;

// expo-router 시험 도구는 OS 링크 구독을 빈 함수로 막는다. 켜진 앱에 들어오는 링크를 흘릴 수 있게 구독을 모은다
const systemUrlListeners = new Set<SystemUrlListener>();
Object.assign(jest.requireMock<Record<string, unknown>>('expo-linking'), {
  addEventListener: (_type: 'url', listener: SystemUrlListener) => {
    systemUrlListeners.add(listener);
    return { remove: () => systemUrlListeners.delete(listener) };
  },
});

const SHARED_TAB_DIRECTORY = join(__dirname, '../../../app/(app)/(tabs)/(me,todos)');

/** 탭마다 함께 쓰는 화면 파일. 화면을 더해도 이 테스트를 고치지 않게 폴더에서 읽는다 */
const SHARED_ROUTES = findRouteFiles(SHARED_TAB_DIRECTORY)
  .filter((file) => !file.endsWith('_layout.tsx'))
  .map((file) =>
    relative(SHARED_TAB_DIRECTORY, file)
      .replace(/\.tsx$/, '')
      .split(sep)
      .join('/'),
  );

/** 1.15.1까지 공개한 탭 첫 화면 경로와 그 탭. 푸시·위젯·링크·기기에 남은 href가 쓰는 외부 계약이라 줄을 지우거나 바꾸지 않는다 */
const PUBLIC_TAB_ROOT_PATHS = [
  ['/feed?date=today', 'feed', '(todos)'],
  ['/mypage', 'mypage/index', '(me)'],
] as const;

/** 1.19.x까지 열리던 메모 주소와 이제 여는 화면. 이미 나간 링크라 줄을 지우지 않는다 */
const RETIRED_MEMO_PATHS = [
  ['memo', '/feed', 'feed'],
  ['memo/create', '/feed', 'feed'],
  ['memo/12', '/feed', 'feed'],
  ['memo/12/ai-review', '/feed', 'feed'],
  ['memo?startVoiceNote=1', '/voice-notes/record', 'voice-note-record'],
] as const;

/**
 * 1.15.1까지 공개한, 탭마다 함께 쓰는 화면 경로. 외부 계약이라 줄을 지우거나 바꾸지 않는다.
 * 앱 밖에서 열면 1.15.1처럼 이 화면을 가진 마이 탭에 열리고 뒤로 가면 내 정보 메뉴다
 */
const PUBLIC_SHARED_TAB_PATHS = [
  // 1.15.1에서는 탭 위 화면이었고 1.15.2부터 탭마다 함께 쓴다
  ['/notifications?category=ALL', 'notifications/index'],
  ['/friends?view=receiver', 'friends/index'],
  ['/friends/search', 'friends/search'],
  ['/friends/add', 'friends/add'],
  ['/friends/invite', 'friends/invite/index'],
  ['/friends/invite/invitees?view=all', 'friends/invite/invitees'],
  ['/achievements', 'achievements/index'],
  ['/achievements/2026/45', 'achievements/[year]/[week]'],
  ['/reports', 'reports/index'],
  ['/reports/report-1', 'reports/[reportId]'],
  ['/whats-new/releases', 'whats-new/releases'],
  ['/settings/notifications', 'settings/notifications/index'],
  ['/settings/notifications/push', 'settings/notifications/push'],
  ['/settings/notifications/weather', 'settings/notifications/weather'],
  ['/settings/notifications/reminder', 'settings/notifications/reminder'],
  ['/settings/blocked-users', 'settings/blocked-users'],
  ['/settings/category-settings', 'settings/category-settings'],
  ['/settings/theme', 'settings/theme'],
  ['/settings/font-size', 'settings/font-size'],
  ['/settings/language', 'settings/language'],
  ['/settings/voice-storage', 'settings/voice-storage'],
  ['/settings/subscription?feature=AI_REPORT', 'settings/subscription'],
  ['/settings/app-icon', 'settings/app-icon'],
  ['/settings/inquiry?category=PAYMENT', 'settings/inquiry'],
  ['/settings/terms', 'settings/terms'],
  ['/settings/profile', 'settings/profile'],
  ['/settings/edit-name', 'settings/edit-name'],
  ['/settings/change-password', 'settings/change-password'],
  ['/settings/linked-accounts', 'settings/linked-accounts'],
  ['/settings/delete-account', 'settings/delete-account'],
] as const;

function createScreen(testID: string) {
  return function RouteScreen() {
    return <Text testID={testID}>{testID}</Text>;
  };
}

interface StateRoute {
  name: string;
  state?: { routes: readonly StateRoute[] };
}

/** 탭 묶음(`(tabs)`)이 Stack에 몇 겹 있는지. 탭 위 화면에서 탭 화면을 잘못 열면 두 겹이 된다 */
function countTabBundles(routes: readonly StateRoute[]): number {
  return routes.reduce(
    (count, route) =>
      count + (route.name === '(tabs)' ? 1 : 0) + countTabBundles(route.state?.routes ?? []),
    0,
  );
}

function PaywallScreen() {
  const openSubscriptionInquiry = useOpenSubscriptionInquiry();

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          openSubscriptionInquiry({
            titleKey: 'subscription:failure.title.storeUnavailable',
            diagnosticCode: 'SUB-TEST',
          })
        }
      >
        <Text>결제 문의</Text>
      </Pressable>
      <QueryErrorActions.Inquiry />
    </>
  );
}

/**
 * 문의하기가 있는 route 시트(시트, 연 화면, 시트 아래 보던 탭, 문의에서 뒤로 가면 나올 화면). 문의는 탭마다 함께 쓰는 화면이라
 * `dismiss-to`로 떠나야 탭 묶음이 한 겹이고 시트 아래 보던 탭에 열린다. 탭 위 화면(상세·제안·날씨)은 그 화면도 닫힌다
 */
const INQUIRY_SHEETS = [
  ['/todo/new', '/feed', '(todos)', '/feed'],
  ['/todo/1/edit', '/feed', '(todos)', '/feed'],
  ['/todo/1/actions', '/feed', '(todos)', '/feed'],
  ['/todo/1/actions', '/todo/1', '(todos)', '/feed'],
  ['/todo/1/date', '/feed', '(todos)', '/feed'],
  ['/todo/1/time', '/feed', '(todos)', '/feed'],
  ['/todo/1/category', '/feed', '(todos)', '/feed'],
  ['/todo/1/sub-todos/2/actions', '/feed', '(todos)', '/feed'],
  ['/todo-categories/3/edit', '/settings/category-settings', '(me)', '/settings/category-settings'],
  [
    '/todo-categories/3/delete',
    '/settings/category-settings',
    '(me)',
    '/settings/category-settings',
  ],
  ['/suggestions/4/category', '/suggestions', '(todos)', '/feed'],
  ['/weather/reschedule', '/weather', '(todos)', '/feed'],
] as const;

/** 켜 둔 앱에서 보던 곳(탭 첫 화면, 그 탭, 위에 띄운 탭 밖 시트 route) */
const WARM_STARTS = [
  ['/feed', '(todos)', null],
  ['/feed', '(todos)', '/todo/new'],
  ['/mypage', '(me)', null],
  ['/mypage', '(me)', '/todo/new'],
] as const;

/** 켜 둔 앱에 들어오는 이동 중 함께 쓰는 화면을 여는 것(이름, 여는 방법, 도착 경로) */
const WARM_SHARED_ENTRIES = [
  ['OS 링크', () => emitSystemUrl(`${ENV.SCHEME}://friends/invite`), '/friends/invite'],
  [
    '쿼리가 붙은 OS 링크',
    () => emitSystemUrl(`${ENV.SCHEME}://settings/inquiry?category=PAYMENT`),
    '/settings/inquiry',
  ],
  [
    '눌린 푸시(openEntryHref)',
    () => openEntryHref({ pathname: '/friends', params: { view: 'receiver' } }),
    '/friends',
  ],
  [
    '동적 경로 푸시(openEntryHref)',
    () => openEntryHref({ pathname: '/reports/[reportId]', params: { reportId: 'report-1' } }),
    '/reports/report-1',
  ],
] as const;

const WARM_CASES = WARM_STARTS.flatMap((start) =>
  WARM_SHARED_ENTRIES.map((entry) => [...start, ...entry] as const),
);

function emitSystemUrl(url: string) {
  for (const listener of systemUrlListeners) {
    listener({ url });
  }
}

/** 앱 루트 레이아웃(`AuthGateLayout`)처럼 `+native-intent`·`openEntryHref`가 지금 탭을 읽게 컨테이너를 묶는다 */
function RootLayout() {
  useBindSelectedTabPath();

  return <Stack screenOptions={{ headerShown: false, animation: 'none' }} />;
}

function InquirySheet() {
  const sheet = useSheetRoute('/feed');

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => sheet.exit({ type: 'dismiss-to', href: '/settings/inquiry' })}
    >
      <Text>시트 문의</Text>
    </Pressable>
  );
}

function FeedScreen() {
  const openMyInvite = useOpenMyInvite();

  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => openMyInvite('friend_strip_empty')}>
        <Text testID="feed">초대하기</Text>
      </Pressable>
      <QueryErrorActions.Inquiry />
    </>
  );
}

function findRouteFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? findRouteFiles(join(directory, entry.name))
      : [join(directory, entry.name)],
  );
}

/** route 파일 이름을 그 화면을 여는 URL로 바꾼다(`reports/[reportId]` → `/reports/1`). 동적 칸은 같은 자리의 고정 경로(`reports/sample`)와 겹치지 않는 값으로 채운다 */
function toSampleUrl(routeName: string) {
  const segments = routeName
    .split('/')
    .filter((segment) => segment !== 'index')
    .map((segment) => segment.replace(/^\[.+\]$/, '1'));
  return `/${segments.join('/')}`;
}

function toPathname(url: string) {
  return url.split('?')[0];
}

async function renderApp(initialUrl: string) {
  const sharedScreens = Object.fromEntries(
    SHARED_ROUTES.map((name) => [`(app)/(tabs)/(me,todos)/${name}`, createScreen(name)]),
  );
  const routes = {
    '+native-intent': NativeIntent,
    _layout: RootLayout,
    '(app)/_layout': {
      default: () => <Stack screenOptions={{ headerShown: false, animation: 'none' }} />,
      unstable_settings: { anchor: '(tabs)' },
    },
    // NativeTabs는 Jest에서 그려지지 않아 같은 탭 라우터를 쓰는 JS Tabs로 대신한다. NativeTabs처럼 처음부터 모든 탭을 띄운다
    '(app)/(tabs)/_layout': {
      default: () => (
        <Tabs backBehavior="initialRoute" screenOptions={{ headerShown: false, lazy: false }}>
          <Tabs.Screen name="(todos)" options={{ tabBarButtonTestID: 'tab-feed' }} />
          <Tabs.Screen name="(me)" options={{ tabBarButtonTestID: 'tab-mypage' }} />
        </Tabs>
      ),
      unstable_settings: tabsSettings,
    },
    '(app)/(tabs)/(todos)/_layout': FeedTabLayout,
    '(app)/(tabs)/(me)/_layout': MyPageTabLayout,
    '(app)/(tabs)/(todos)/feed/index': FeedScreen,
    '(app)/(tabs)/(me)/mypage/index': createScreen('mypage/index'),
    '(app)/(tabs)/(todos)/search/index': createScreen('search'),
    ...sharedScreens,
    '(app)/todo/[todoId]/index': createScreen('todo'),
    '(app)/nudges/[nudgeId]': createScreen('nudge'),
    '(app)/whats-new/index': createScreen('whats-new'),
    '(app)/voice-notes/record': createScreen('voice-note-record'),
    '(app)/paywall': PaywallScreen,
    '(app)/todo/new': InquirySheet,
    '(app)/todo/[todoId]/edit': InquirySheet,
    '(app)/todo/[todoId]/actions': InquirySheet,
    '(app)/todo/[todoId]/date': InquirySheet,
    '(app)/todo/[todoId]/time': InquirySheet,
    '(app)/todo/[todoId]/category': InquirySheet,
    '(app)/todo/[todoId]/sub-todos/[subTodoId]/actions': InquirySheet,
    '(app)/todo-categories/[categoryId]/edit': InquirySheet,
    '(app)/todo-categories/[categoryId]/delete': InquirySheet,
    '(app)/suggestions/index': createScreen('suggestions'),
    '(app)/suggestions/[suggestionId]/category': InquirySheet,
    '(app)/weather/reschedule': InquirySheet,
    '(app)/weather/_layout': () => (
      <Stack screenOptions={{ headerShown: false, animation: 'none' }} />
    ),
    '(app)/weather/index': createScreen('weather'),
    '(app)/weather/settings': createScreen('weather/settings'),
  };

  // Metro는 route 파일을 경로 순으로 올리고, 탭이 정해지지 않은 링크가 고르는 그룹이 이 순서를 따른다. 같은 순서로 올린다
  return renderAppRoute(
    Object.fromEntries(Object.entries(routes).sort(([a], [b]) => (a < b ? -1 : 1))),
    { url: initialUrl },
  );
}

describe('탭 Stack 라우팅', () => {
  beforeEach(() => {
    stubWindowDimensions(390);
  });

  describe('탭 안에서 연 화면은 누른 탭에 쌓인다', () => {
    it('할 일 탭에서 초대하기를 누르고 뒤로 가면 할 일 탭이다', async () => {
      // Given
      const route = await renderApp('/feed');
      // 첫 렌더가 끝나야 router가 준비된다. 다시 그려져야 버튼이 쥔 push가 실제 push로 바뀐다
      await act(() => router.setParams({ date: 'today' }));

      // When
      await act(async () => fireEvent.press(screen.getByRole('button', { name: '초대하기' })));

      // Then
      expect(route.getPathname()).toBe('/friends/invite');
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'friends', 'invite']);

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'feed']);
      expect(route.getSearchParams()).toEqual({ date: 'today' });
    });

    it('할 일 탭에서 더 들어가도(친구 찾기 → 친구 추가) 할 일 탭에 쌓이고 차례로 돌아온다', async () => {
      // Given
      const route = await renderApp('/feed');

      // When
      await act(() => router.push('/friends/search'));
      await act(() => router.navigate('/friends/add'));

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'friends', 'add']);

      // When
      await act(() => router.back());

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'friends', 'search']);

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
    });

    it('탭 안 오류 문의는 그 탭에 쌓고 뒤로 가면 보던 화면이다', async () => {
      // Given
      const route = await renderApp('/feed');

      // When
      await act(async () => fireEvent.press(screen.getByTestId('query-error-inquiry')));

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'settings', 'inquiry']);

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
    });

    it('마이 탭에서 연 화면은 마이 탭에 쌓이고 뒤로 가면 내 정보 메뉴다', async () => {
      // Given
      const route = await renderApp('/mypage');

      // When
      await act(() => router.push('/settings/notifications'));
      await act(() => router.push('/settings/notifications/push'));

      // Then
      expect(route.getSegments()).toEqual([
        '(app)',
        '(tabs)',
        '(me)',
        'settings',
        'notifications',
        'push',
      ]);

      // When
      await act(() => router.back());
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/mypage');
    });

    it('검색에서 연 할 일 상세는 탭 위에 열리고 뒤로 가면 검색, 그다음은 할 일 목록이다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.push('/search'));
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'search']);

      // When
      await act(() => router.push({ pathname: '/todo/[todoId]', params: { todoId: 42 } }));

      // Then
      expect(route.getSegments()).toEqual(['(app)', 'todo', '[todoId]']);
      expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/search');

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
    });

    it('다른 탭에 갔다 돌아오면 그 탭에 쌓아 둔 화면이 그대로다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.push('/friends/invite'));

      // When
      await act(async () => fireEvent.press(screen.getByTestId('tab-mypage')));

      // Then
      expect(route.getPathname()).toBe('/mypage');

      // When
      await act(async () => fireEvent.press(screen.getByTestId('tab-feed')));

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'friends', 'invite']);
    });
  });

  it('탭 첫 화면으로 가면 그 탭으로 바뀐다(마이 탭 친구 목록 → 친구 피드)', async () => {
    // Given
    const route = await renderApp('/mypage');
    await act(() => router.push('/friends'));

    // When
    await act(() => router.navigate({ pathname: '/feed', params: { friendId: 'friend-1' } }));

    // Then
    expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'feed']);
    expect(route.getSearchParams()).toEqual({ friendId: 'friend-1' });

    // When
    await act(async () => fireEvent.press(screen.getByTestId('tab-mypage')));

    // Then
    expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(me)', 'friends']);
  });

  describe('꺼진 앱으로 들어온 링크(콜드)는 화면을 가진 탭에 열고 그 탭 첫 화면을 아래에 둔다', () => {
    afterEach(clearColdStartPath);

    it.each(PUBLIC_TAB_ROOT_PATHS)(
      '%s는 URL 그대로 그 탭의 첫 화면에 열린다',
      async (url, routeName, tabGroup) => {
        // When
        const route = await renderApp(
          String(NativeIntent.redirectSystemPath({ path: url, initial: true })),
        );

        // Then
        expect(route.getPathname()).toBe(toPathname(url));
        expect(route.getSegments()[2]).toBe(tabGroup);
        expect(screen.getByTestId(routeName)).toBeTruthy();
      },
    );

    it.each(RETIRED_MEMO_PATHS)(
      '없어진 메모 주소 %s는 %s를 열고 뒤로 가도 할 일 화면이다',
      async (url, pathname, routeName) => {
        // When
        const route = await renderApp(
          String(
            NativeIntent.redirectSystemPath({ path: `${ENV.SCHEME}://${url}`, initial: true }),
          ),
        );

        // Then
        expect(route.getPathname()).toBe(pathname);
        expect(screen.getByTestId(routeName)).toBeTruthy();

        // When
        await act(async () => {
          if (router.canGoBack()) {
            router.back();
          }
        });

        // Then
        expect(route.getPathname()).toBe('/feed');
      },
    );

    it.each(PUBLIC_SHARED_TAB_PATHS)(
      '%s는 URL 그대로 마이 탭에 열리고 뒤로 가면 내 정보 메뉴다',
      async (url, routeName) => {
        // When
        const route = await renderApp(
          String(NativeIntent.redirectSystemPath({ path: url, initial: true })),
        );

        // Then
        expect(route.getPathname()).toBe(toPathname(url));
        expect(route.getSegments()[2]).toBe('(me)');
        expect(screen.getByTestId(routeName)).toBeTruthy();

        // When
        await act(() => router.back());

        // Then
        expect(route.getPathname()).toBe('/mypage');
      },
    );

    it.each(SHARED_ROUTES)(
      '함께 쓰는 화면 파일(%s)은 따로 적지 않아도 마이 탭에 열린다',
      async (routeName) => {
        // When
        const route = await renderApp(toSampleUrl(routeName));

        // Then
        expect(route.getSegments()[2]).toBe('(me)');
        expect(screen.getByTestId(routeName)).toBeTruthy();

        // When
        await act(() => router.back());

        // Then
        expect(route.getPathname()).toBe('/mypage');
      },
    );
  });

  describe('켜진 앱에 들어온 이동(웜)은 보던 탭에 연다', () => {
    it('탭 안 화면을 보던 중 들어온 링크는 그 탭 Stack에 쌓이고 뒤로 가면 보던 화면이다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.push('/friends/search'));

      // When
      await act(async () => emitSystemUrl(`${ENV.SCHEME}://friends/invite`));

      // Then
      expect(route.getPathname()).toBe('/friends/invite');
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'friends', 'invite']);

      // When
      await act(() => router.back());

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'friends', 'search']);
    });

    it.each(RETIRED_MEMO_PATHS)(
      '없어진 메모 주소 %s는 마이 탭 시트 위에서 열어도 %s를 열고 탭 묶음을 두 겹 쌓지 않는다',
      async (url, pathname, routeName) => {
        // Given
        const route = await renderApp('/mypage');
        await act(() => router.push('/todo/new'));

        // When
        await act(async () => emitSystemUrl(`${ENV.SCHEME}://${url}`));

        // Then
        expect(route.getPathname()).toBe(pathname);
        expect(screen.getByTestId(routeName)).toBeTruthy();
        expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);
      },
    );

    it.each(WARM_CASES)(
      '%s 탭(%s, 시트 %s)에서 %s로 연 함께 쓰는 화면은 그 탭에 열리고 뒤로 가면 탭 첫 화면이다',
      async (startUrl, tabGroup, sheetUrl, _entryName, enter, pathname) => {
        // Given
        const route = await renderApp(startUrl);
        if (sheetUrl != null) {
          await act(() => router.push(sheetUrl));
        }

        // When
        await act(async () => enter());

        // Then
        expect(route.getPathname()).toBe(pathname);
        expect(route.getSegments()[2]).toBe(tabGroup);
        expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);

        // When
        await act(() => router.back());

        // Then
        expect(route.getPathname()).toBe(startUrl);
        expect(route.getSegments()[2]).toBe(tabGroup);
      },
    );

    it.each(SHARED_ROUTES)(
      '함께 쓰는 화면 파일(%s)은 할 일 탭 시트 위에서 링크로 열어도 할 일 탭에 열린다',
      async (routeName) => {
        // Given
        const route = await renderApp('/feed');
        await act(() => router.push('/todo/new'));

        // When
        await act(async () => emitSystemUrl(`${ENV.SCHEME}:/${toSampleUrl(routeName)}`));

        // Then
        expect(route.getSegments()[2]).toBe('(todos)');
        expect(screen.getByTestId(routeName)).toBeTruthy();

        // When
        await act(() => router.back());

        // Then
        expect(route.getPathname()).toBe('/feed');
      },
    );

    it('한 탭에만 있는 화면(위젯의 피드)은 시트 위에서 열어도 그 화면의 탭으로 바뀐다', async () => {
      // Given
      const route = await renderApp('/mypage');
      await act(() => router.push('/todo/new'));

      // When
      await act(async () => emitSystemUrl(`${ENV.SCHEME}://feed?date=today`));

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'feed']);
      expect(route.getSearchParams()).toEqual({ date: 'today' });
      expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);
    });

    it('탭 위 화면(새 기능 소개)은 이름이 함께 쓰는 화면과 겹쳐도 탭 위에 연다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.push('/todo/new'));

      // When
      await act(async () => emitSystemUrl(`${ENV.SCHEME}://whats-new`));

      // Then
      expect(route.getSegments()).toEqual(['(app)', 'whats-new']);
      expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);
    });
  });

  describe('알림함은 탭마다 함께 쓰는 화면이다', () => {
    it('할 일 탭 종으로 연 알림함의 행은 같은 탭에 쌓이고 뒤로 가면 알림함이다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.navigate('/notifications'));

      // When
      await act(() => router.navigate({ pathname: '/friends', params: { view: 'receiver' } }));

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'friends']);
      expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);

      // When
      await act(() => router.back());

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'notifications']);

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
    });

    it('알림함 행이 연 할 일 상세는 탭 위에 열리고 뒤로 가면 알림함이다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.navigate('/notifications'));

      // When
      await act(() => router.navigate({ pathname: '/todo/[todoId]', params: { todoId: 42 } }));

      // Then
      expect(route.getSegments()).toEqual(['(app)', 'todo', '[todoId]']);
      expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);

      // When
      await act(() => router.back());

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'notifications']);
    });

    it('콕 상세(탭 위)에서 알림함으로 돌아가면 콕 상세를 닫고 아래 보던 탭의 알림함을 연다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.push({ pathname: '/nudges/[nudgeId]', params: { nudgeId: 7 } }));

      // When
      await act(() => dismissToTab('/notifications'));

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'notifications']);
      expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
    });
  });

  describe('탭 위 화면은 탭을 새로 쌓지 않고 아래 탭 묶음으로 돌아간다', () => {
    it('결제 모달에서 리포트로 떠나면 모달을 닫고 아래 보던 탭에 연다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.push('/paywall'));

      // When
      await act(() => dismissToTab('/reports'));

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'reports']);
      expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
    });

    it('결제 모달에서 연 결제 문의는 모달을 닫고 아래 보던 탭에서 연다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.push('/paywall'));

      // When
      await act(async () => fireEvent.press(screen.getByRole('button', { name: '결제 문의' })));

      // Then
      expect(route.getSegments()).toEqual(['(app)', '(tabs)', '(todos)', 'settings', 'inquiry']);
      expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
    });

    it('결제 모달의 오류 문의도 탭 묶음을 두 겹 쌓지 않는다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.push('/paywall'));

      // When
      await act(async () => fireEvent.press(screen.getByTestId('query-error-inquiry')));

      // Then
      expect(route.getPathname()).toBe('/settings/inquiry');
      expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);
    });

    it.each(INQUIRY_SHEETS)(
      '%s 시트(%s 위)에서 문의로 떠나면 시트를 닫고 아래 보던 탭 %s에서 연다',
      async (sheetUrl, underUrl, tabGroup, backPathname) => {
        // Given
        const route = await renderApp(underUrl);
        await act(() => router.push(sheetUrl));

        // When
        await act(async () => fireEvent.press(screen.getByRole('button', { name: '시트 문의' })));

        // Then
        expect(route.getSegments()).toEqual(['(app)', '(tabs)', tabGroup, 'settings', 'inquiry']);
        expect(countTabBundles(route.getRouterState()?.routes ?? [])).toBe(1);

        // When
        await act(() => router.back());

        // Then
        expect(route.getPathname()).toBe(backPathname);
      },
    );

    it('할 일 댓글 링크는 탭 위에 열리고 뒤로 가면 할 일 탭이다', async () => {
      // Given
      const route = await renderApp('/todo/42?comment=7');

      // Then
      expect(route.getPathname()).toBe('/todo/42');
      expect(route.getSearchParams()).toMatchObject({ comment: '7' });

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
    });

    it('할 일 탭에서 연 업셀 결제는 탭 위 모달로 열리고 닫으면 할 일 탭 그대로다', async () => {
      // Given
      const route = await renderApp('/feed?date=2026-11-09');

      // When
      await act(() => router.push({ pathname: '/paywall', params: { feature: 'AI_SUGGESTION' } }));

      // Then
      expect(route.getSegments()).toEqual(['(app)', 'paywall']);
      expect(route.getSearchParams()).toEqual({ feature: 'AI_SUGGESTION' });

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
      expect(route.getSearchParams()).toEqual({ date: '2026-11-09' });
      expect(router.canGoBack()).toBe(false);
    });

    it('날씨 화면에서 연 날씨 알림 설정은 날씨 Stack에 쌓이고 뒤로 가면 날씨다', async () => {
      // Given
      const route = await renderApp('/feed');
      await act(() => router.push('/weather'));

      // When
      await act(() => router.push('/weather/settings'));

      // Then
      expect(route.getSegments()).toEqual(['(app)', 'weather', 'settings']);

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/weather');

      // When
      await act(() => router.back());

      // Then
      expect(route.getPathname()).toBe('/feed');
      expect(router.canGoBack()).toBe(false);
    });
  });
});
