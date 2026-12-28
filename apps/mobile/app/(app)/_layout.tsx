import { openSupportMail } from '@src/bootstrap/navigation/open-support-mail';
import { useErrorReporter } from '@src/bootstrap/providers/di-context';
import { TodoReminderProvider } from '@src/bootstrap/providers/todo-reminder-provider';
import {
  refetchOnQuotaReset,
  useGetEntitlementsQueryOptions,
} from '@src/features/billing/subscription/queries/entitlement.queries';
import { useRecordTodoCompletion } from '@src/features/device/activation/hooks/use-record-todo-completion';
import { useRecordTodoCreated } from '@src/features/device/activation/hooks/use-record-todo-created';
import { useAuthStatus } from '@src/features/identity/auth/hooks/use-auth-status';
import { useLogoutMutationOptions } from '@src/features/identity/auth/queries/auth.mutations';
import { useOfferMarketingPushAfterCompletion } from '@src/features/notification/hooks/use-offer-marketing-push-after-completion';
import { useMarkPushOnboardingGuardRendered } from '@src/features/notification/hooks/use-push-onboarding-guard';
import { useRefreshWhenTodoImportFinishes } from '@src/features/planning/todo-import/hooks/use-refresh-when-todo-import-finishes';
import { useResumeTodoImportUpload } from '@src/features/planning/todo-import/hooks/use-resume-todo-import-upload';
import { useRefreshNudgesOnNewDay } from '@src/features/social/nudge/hooks/use-refresh-nudges-on-new-day';
import { classifyError, getErrorReportTags } from '@src/shared/errors';
import { useIsHeaderInSideRail } from '@src/shared/hooks/use-is-header-in-side-rail';
import { useTranslation } from '@src/shared/i18n';
import { findFocusedRoute } from '@src/shared/navigation/find-focused-route';
import { useAppTheme } from '@src/shared/providers/theme-provider';
import {
  HStack,
  QueryErrorActions,
  Result,
  SHEET_ROUTE_SCREEN_OPTIONS,
  StyledSafeAreaView,
  TextButton,
  useStackScreenOptions,
  VStack,
  ErrorIllustration,
} from '@src/shared/ui';
import { useMutation, useQuery, useQueryErrorResetBoundary } from '@tanstack/react-query';
import { type ErrorBoundaryProps, Stack } from 'expo-router';
import { useNavigationState } from 'expo-router/react-navigation';
import { useEffect } from 'react';
import { useResolveClassNames } from 'uniwind';

const SHEET_ROUTES = [
  'todo/new',
  'todo/[todoId]/actions',
  'todo/[todoId]/edit',
  'todo/[todoId]/date',
  'todo/[todoId]/time',
  'todo/[todoId]/category',
  'todo/[todoId]/thanks',
  'todo/[todoId]/report',
  'todo/[todoId]/comments/[commentId]/report',
  'todo/[todoId]/sub-todos/new',
  'todo/[todoId]/sub-todos/[subTodoId]/actions',
  'todo/[todoId]/sub-todos/[subTodoId]/edit',
  'todo-categories/new',
  'todo-categories/[categoryId]/edit',
  'todo-categories/[categoryId]/delete',
  'users/[userId]/block',
  'users/[userId]/report',
  'users/[userId]/nudge',
  'suggestions/[suggestionId]/category',
  'cat-badges/[catBadgeId]',
] as const;
const SHEET_ROUTE_NAMES: ReadonlySet<string> = new Set(SHEET_ROUTES);

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function AppLayout() {
  const { backgroundColor } = useResolveClassNames('bg-background');
  const headerOptions = useStackScreenOptions();
  const { t } = useTranslation(['todo', 'ai']);
  // 알림 안내 화면의 Stack.Protected guard라 내비게이터를 그리는 레이아웃이 판정한다
  const isPushOnboardingDue = useMarkPushOnboardingGuardRendered();

  return (
    <TodoReminderProvider>
      <Stack
        screenOptions={{
          // 탭·상세는 각자 Stack.Screen·안쪽 Stack으로 헤더를 켠다. 여기서 켜면 탭 위에 헤더가 겹친다
          headerShown: false,
          animation: 'slide_from_right',
          animationTypeForReplace: 'push',
          contentStyle: { backgroundColor },
        }}
      >
        <Stack.Screen name="(tabs)" />
        {/* 시트 위에 링크로 열면 iOS가 화면을 모달로 띄운다. 머리를 화면이 그려진 뒤에 켜면 내용이 머리 밑으로 들어가 제목이 가린다 */}
        <Stack.Screen
          name="todo/[todoId]/index"
          options={{ ...headerOptions, title: t('todo:detail.pageTitle') }}
        />
        <Stack.Screen
          name="nudges/[nudgeId]"
          options={{ ...headerOptions, title: t('todo:interaction.detailTitle') }}
        />
        <Stack.Screen
          name="suggestions/index"
          options={{ ...headerOptions, title: t('ai:titles.suggestions') }}
        />
        {/* 푸시·위젯·링크로 날씨를 다시 열 때 Skia 장면이 겹겹이 쌓이지 않게 있던 날씨 화면으로 돌아간다 */}
        <Stack.Screen name="weather" dangerouslySingular />
        {/* 닫기가 헤더 오른쪽에 있는 흐름이라 아래에서 올린다. 기능으로 떠날 때 그 화면의 토스트·동의 시트가 가려지지 않게 시스템 모달은 쓰지 않는다 */}
        <Stack.Screen
          name="whats-new/index"
          options={{
            ...headerOptions,
            title: '',
            headerBackVisible: false,
            animation: 'slide_from_bottom',
          }}
        />
        {/* 업셀 결제는 지금 맥락 위에 올리는 흐름이라 닫기만 둔다(오른쪽) */}
        <Stack.Screen
          name="paywall"
          options={{
            ...headerOptions,
            title: '',
            headerBackVisible: false,
            animation: 'slide_from_bottom',
          }}
        />
        {/* 받은 보상을 못 보고 밀려 내려가지 않게 시트가 아니라 닫기가 있는 화면이다 */}
        <Stack.Screen
          name="invite-welcome/[friendId]"
          options={{
            ...headerOptions,
            title: '',
            headerBackVisible: false,
            animation: 'slide_from_bottom',
          }}
        />
        {/* 녹음을 실수로 잃지 않게 스와이프로 닫지 않는다. 시스템 모달은 쓰지 않는다(토스트·한도 안내가 그 뒤로 가려진다) */}
        <Stack.Screen
          name="voice-notes"
          options={{ animation: 'slide_from_bottom', gestureEnabled: false }}
        />
        {SHEET_ROUTES.map((name) => (
          <Stack.Screen key={name} name={name} options={SHEET_ROUTE_SCREEN_OPTIONS} />
        ))}
        {/* 답변 뒤 가드가 이 화면만 제거해야 아래에 있던 탭별 이동 기록이 남는다 */}
        <Stack.Protected guard={isPushOnboardingDue}>
          <Stack.Screen
            name="onboarding/notifications"
            options={{
              ...headerOptions,
              title: '',
              headerBackVisible: false,
              animation: 'fade',
              gestureEnabled: false,
            }}
          />
        </Stack.Protected>
      </Stack>
      <FeedStatusBar />
      <EntitlementWatcher />
      <TodoEventWatchers />
      <TodoImportWatchers />
      <NudgeWatcher />
    </TodoReminderProvider>
  );
}

/**
 * 할 일 목록의 주황 머리 위에서만 상태 표시줄을 흰색으로 둔다. iOS는 네이티브 탭 안쪽 화면과 시트 route의 `statusBarStyle`을
 * 묻지 않아, 이 그룹을 담은 바깥 화면에 정한다. 시트가 떠 있으면 시트 밑 화면을 본다.
 * iPhone Duo의 옆 레일에서는 시계가 주황 머리보다 아래에 있어 다른 화면과 같다
 */
function FeedStatusBar() {
  const { resolvedTheme } = useAppTheme();
  const isHeaderInSideRail = useIsHeaderInSideRail();
  const isFeedShown = useNavigationState(
    (state) =>
      findFocusedRoute(state, { isSkipped: ({ name }) => SHEET_ROUTE_NAMES.has(name) })?.name ===
      'feed/index',
  );

  const isOnOrange = isFeedShown && !isHeaderInSideRail;

  return (
    <Stack.Screen
      options={{ statusBarStyle: isOnOrange || resolvedTheme === 'dark' ? 'light' : 'dark' }}
    />
  );
}

// 쿼리 구독마다 타이머가 생기므로 로그인한 동안 이곳 하나만 초기화 시각에 다시 받는다.
function EntitlementWatcher() {
  useQuery({
    ...useGetEntitlementsQueryOptions(),
    refetchInterval: refetchOnQuotaReset,
    notifyOnChangeProps: [],
    throwOnError: false,
  });

  return null;
}

/** 레이아웃은 내비게이터만 둔다. 할 일 이벤트를 듣는 훅은 null을 그리는 형제에서 부른다 */
function TodoEventWatchers() {
  useRecordTodoCreated();
  useRecordTodoCompletion();
  useOfferMarketingPushAfterCompletion();

  return null;
}

/** 끊긴 캘린더 업로드를 이어 가고, 떠난 사이 끝난 가져오기의 할 일을 다시 받는 감시. 레이아웃이 다시 그려지지 않게 null을 그리는 형제에 둔다 */
function TodoImportWatchers() {
  useResumeTodoImportUpload();
  useRefreshWhenTodoImportFinishes();

  return null;
}

/** 자정에 콕 상태를 다시 받는 감시. 날짜가 바뀔 때 레이아웃이 다시 그려지지 않게 null을 그리는 형제에 둔다 */
function NudgeWatcher() {
  useRefreshNudgesOnNewDay();

  return null;
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const status = useAuthStatus();
  const logout = useMutation(useLogoutMutationOptions());
  const errorReporter = useErrorReporter();
  const { reset: resetQueryErrors } = useQueryErrorResetBoundary();
  const { t } = useTranslation();

  // 세션이 끝난 뒤 도착한 401만 조용히 로그인으로 넘기고, 세션이 살아있는데 새어 온 401은 재시도 UI를 보인다
  const isAuthTransition =
    status !== 'authenticated' && classifyError(error).kind === 'auth-expired';

  useEffect(() => {
    if (isAuthTransition) {
      return;
    }

    errorReporter.captureException(error, {
      feature: 'error_boundary',
      ...getErrorReportTags(error),
    });
  }, [error, errorReporter, isAuthTransition]);

  if (isAuthTransition) {
    return null;
  }

  // 실패한 Suspense 조회는 리셋 없이 다시 마운트하면 재요청 없이 같은 오류를 다시 던진다
  const handleRetryPress = () => {
    resetQueryErrors();
    retry();
  };

  return (
    <StyledSafeAreaView className="flex-1 bg-background">
      <Result
        icon={<ErrorIllustration />}
        title={t('errorBoundary.title')}
        description={t('errorBoundary.description')}
        button={
          <VStack align="center" gap={12}>
            <Result.Button isDisabled={logout.isPending} onPress={handleRetryPress}>
              {t('actions.retry')}
            </Result.Button>
            <HStack align="center" justify="center" gap={16}>
              {/* 이 화면이 그려지면 문의 화면을 가진 내비게이터가 내려가 있고 로그아웃 상태일 수도 있어 메일로 연다 */}
              <QueryErrorActions.Inquiry onPress={openSupportMail} />
              {status !== 'unauthenticated' && (
                <TextButton size="sm" isDisabled={logout.isPending} onPress={() => logout.mutate()}>
                  {t('appError.logout')}
                </TextButton>
              )}
            </HStack>
          </VStack>
        }
      />
    </StyledSafeAreaView>
  );
}
