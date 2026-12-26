import { useClaimDeviceDataForUser } from '@src/bootstrap/hooks/use-claim-device-data-for-user';
import { useOrientationLock } from '@src/bootstrap/hooks/use-orientation-lock';
import { useSyncUserIdentity } from '@src/bootstrap/hooks/use-sync-user-identity';
import { useWidgetAppEntry } from '@src/bootstrap/hooks/use-widget-app-entry';
import { invalidateOnNotificationReceived } from '@src/bootstrap/query/notification-received-invalidation';
import type { AuthStatus } from '@src/core/session/auth-status';
import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import { NOTIFICATION_ENTRY_HOLD_MAX_MS } from '@src/features/notification/constants/notification.constants';
import { useAppEntrySegmentSync } from '@src/features/notification/hooks/use-app-entry-segment-sync';
import { usePushNotificationEntry } from '@src/features/notification/hooks/use-push-notification-entry';
import { usePushNotificationResponse } from '@src/features/notification/hooks/use-push-notification-response';
import type { feedParamsSchema } from '@src/features/planning/todo/schemas/feed-params.schema';
import { useInstallReferrerCapture } from '@src/features/social/invite/hooks/use-install-referrer-capture';
import { useResendVoiceNotePlans } from '@src/features/voice/hooks/use-resend-voice-note-plans';
import { SECOND_MS } from '@src/shared/constants/time-units';
import { useScreenName } from '@src/shared/hooks/use-screen-name';
import { type PaneDetailScreen, useScreenTracking } from '@src/shared/hooks/use-screen-tracking';
import { useBindSelectedTabPath } from '@src/shared/navigation/selected-tab-path';
import { useAppTheme } from '@src/shared/providers/theme-provider';
import type { ScreenName } from '@src/shared/utils/to-screen-name';
import { useIsRestoring, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useResolveClassNames } from 'uniwind';
import type { z } from 'zod';

const ROOT_STACK_ANIMATION_DURATION_MS = 250;

/** 첫 화면을 정하는 동안 스플래시 뒤로 지나가는 입구(Index·복원 대기·Android OAuth 콜백). 사용자가 보지 못해 조회로 세지 않는다 */
const ENTRY_REDIRECT_SCREENS: ReadonlySet<ScreenName> = new Set([
  '/',
  '/loading',
  '/auth/[provider]',
]);

/** 로그인하지 않고도 열리는 화면. 여기서 시작하면 로그인 첫 화면을 기다리지 않고 스플래시를 내린다 */
const SIGNED_OUT_SCREENS: ReadonlySet<ScreenName> = new Set([
  '/invite',
  '/invite/[inviteCode]',
  '/email-login',
  '/sign-up',
  '/forgot-password',
  '/verify-email',
]);

/** 첫 화면이 뜨지 못해도 스플래시에 갇히지 않게 하는 상한 */
const FIRST_SCREEN_SPLASH_HOLD_MAX_MS = 3 * SECOND_MS;

/** 넓은 화면(iPad·폴더블)에서 목록 옆 칸에 여는 상세. 좁은 화면의 상세 route 이름으로 세 두 화면 크기의 조회 수를 견줄 수 있다 */
const PANE_DETAIL_SCREENS = [
  {
    listScreen: '/feed',
    param: 'todoId' satisfies keyof z.output<typeof feedParamsSchema>,
    detailScreen: '/todo/[todoId]',
  },
] as const satisfies readonly PaneDetailScreen[];

export function AuthGateLayout() {
  const status = useAuthStatus();
  const isRestoring = useIsRestoring();
  const { resolvedTheme } = useAppTheme();
  const entry = usePushNotificationEntry();
  const { backgroundColor } = useResolveClassNames('bg-background');
  const isAuthenticated = status === 'authenticated';
  // `locked`(키체인 잠김)는 미인증이 아니라 "아직 모름"이다 — 로그인 화면으로 내려보내지 않는다.
  // 저장한 조회 캐시를 복원하는 동안에도 기다려야 화면의 Suspense 조회가 복원과 겹쳐 새로 요청하지 않는다.
  // 눌린 푸시의 읽음 확인 중에도 기다려야 Index가 목적지로 바로 가 피드가 먼저 focus되지 않는다.
  const isLoading = status === 'loading' || status === 'locked' || isRestoring || entry.isResolving;
  // 첫 화면이 정해질 때까지 스플래시를 둬 로딩 스피너가 한 번 깜빡이지 않게 한다. 잠긴 키체인은 기다림이 길어 스피너로 넘긴다
  const isEntryPending = entry.isResolving || entry.isRedirecting;
  const isSplashDone = status !== 'loading' && !isRestoring && !isEntryPending;
  // 화면 조회도 같은 가드를 읽어 막힌 route에 잠깐 머문 focus를 세지 않는다
  const routeGuards = {
    loading: isLoading,
    '(app)': isAuthenticated,
    '(auth)': !isAuthenticated && !isLoading,
  };
  // 세션 없이 복원이 끝나거나 로그아웃하면 빈 index를 거치지 않고 로그인 화면으로 바로 바꾼다
  const signedOutTarget = routeGuards['(auth)'] ? '(auth)' : 'index';
  const guardedRoutes = new Set(
    Object.entries(routeGuards)
      .filter(([, isAllowed]) => !isAllowed)
      .map(([routeName]) => routeName),
  );

  useBindSelectedTabPath();

  useEffect(() => {
    if (!isEntryPending) {
      return;
    }
    const timer = setTimeout(() => SplashScreen.hide(), NOTIFICATION_ENTRY_HOLD_MAX_MS);
    return () => clearTimeout(timer);
  }, [isEntryPending]);

  // Stack을 항상 렌더링해 navigationRef가 즉시 ready가 되도록 한다. cold start의 push 알림 탭에서 "Attempted to navigate before mounting the Root Layout" 크래시를 막는다
  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          statusBarStyle: resolvedTheme === 'dark' ? 'light' : 'dark',
          animation: 'fade',
          animationDuration: ROOT_STACK_ANIMATION_DURATION_MS,
          animationTypeForReplace: 'pop',
          contentStyle: { backgroundColor },
        }}
      >
        {/* 바꿔 끼울 때는 떠나는 화면의 전환을 쓴다. 입구를 떠나는 페이드가 스플래시보다 늦게 끝나면 첫 화면이 희게 비친다 */}
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        {/* 초대 카드·코드 입력은 로그인 전에도 열린다. 로그인 뒤 다시 연 카드가 로그인 전 카드를 대신해 끝난 카드가 아래에 남지 않는다 */}
        <Stack.Screen name="invite" dangerouslySingular />

        <Stack.Protected guard={routeGuards.loading} redirectTo={signedOutTarget}>
          <Stack.Screen name="loading" options={{ animation: 'none' }} />
        </Stack.Protected>

        <Stack.Protected guard={routeGuards['(app)']} redirectTo={signedOutTarget}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>

        <Stack.Protected guard={routeGuards['(auth)']} redirectTo="index">
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
      <RouteWatchers guardedRoutes={guardedRoutes} />
      {isSplashDone && <SplashHider status={status} />}
      <WindowWatchers />
      <SessionWatchers />
      <AppEntryWatchers />
    </>
  );
}

/**
 * URL을 읽는 루트 훅은 레이아웃이 아니라 null을 그리는 이 형제에서 부른다.
 * `setParams`·이동마다 이것만 다시 그려지고 AuthGateLayout·Stack은 그대로다
 */
function RouteWatchers({ guardedRoutes }: { guardedRoutes: ReadonlySet<string> }) {
  useScreenTracking({
    untrackedScreens: ENTRY_REDIRECT_SCREENS,
    guardedRoutes,
    paneDetailScreens: PANE_DETAIL_SCREENS,
  });
  useWidgetAppEntry();
  useAppEntrySegmentSync();

  return null;
}

/** 스플래시의 실타래가 그대로 이어져야 하는 로그인 첫 화면은 그릴 준비가 됐을 때 스스로 내린다(`LoginHero`의 `onReady`) */
function SplashHider({ status }: { status: AuthStatus }) {
  const screenName = useScreenName();
  const isLoginNext = status === 'unauthenticated' && !SIGNED_OUT_SCREENS.has(screenName);
  // 입구에서 내리면 다음 화면을 그리는 동안 빈 바탕이 보인다
  const isLeavingEntry = status === 'authenticated' && ENTRY_REDIRECT_SCREENS.has(screenName);
  const isFirstScreenPending = isLoginNext || isLeavingEntry;

  useEffect(() => {
    if (isFirstScreenPending) {
      const timer = setTimeout(() => SplashScreen.hide(), FIRST_SCREEN_SPLASH_HOLD_MAX_MS);
      return () => clearTimeout(timer);
    }
    // 첫 화면이 그려진 다음 프레임에 내려야 앞 화면이 비치지 않는다. Skia로 그리는 할 일 머리의 물결은 거기서 한 프레임 더 늦다
    const frame = {
      id: requestAnimationFrame(() => {
        frame.id = requestAnimationFrame(() => SplashScreen.hide());
      }),
    };
    return () => cancelAnimationFrame(frame.id);
  }, [isFirstScreenPending]);

  return null;
}

// 아래 셋도 레이아웃이 아니라 null 형제에서 부른다. 효과 순서(창 → 내 정보 → 진입)는 레이아웃 몸체에서 부를 때와 같다

/** 창 크기를 구독해 Mac·iPad 창 크기를 바꾸는 동안 이것만 다시 그려진다 */
function WindowWatchers() {
  useOrientationLock();

  return null;
}

/** 내 정보(`data`·`dataUpdatedAt`)를 구독해 내 정보를 다시 받을 때 이것만 다시 그려진다 */
function SessionWatchers() {
  useSyncUserIdentity();
  const accountId = useClaimDeviceDataForUser();
  useResendVoiceNotePlans(accountId);

  return null;
}

/** 푸시 응답은 목적지를 창 크기로 고르므로 창 크기도 구독한다. 레이아웃은 결과(entry)만 읽는다 */
function AppEntryWatchers() {
  useInstallReferrerCapture();
  const queryClient = useQueryClient();
  usePushNotificationResponse({
    invalidateByType: (type) => invalidateOnNotificationReceived(queryClient, type),
  });

  return null;
}
