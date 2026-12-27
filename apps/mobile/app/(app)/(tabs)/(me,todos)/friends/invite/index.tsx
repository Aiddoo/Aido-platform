import { InviteNotice } from '@src/features/social/invite/components/invite-notice';
import { InviteOffer } from '@src/features/social/invite/components/invite-offer';
import { InvitePawPrintBoard } from '@src/features/social/invite/components/invite-paw-print-board';
import { InviteShareActions } from '@src/features/social/invite/components/invite-share-actions';
import { InvitedFriendSummary } from '@src/features/social/invite/components/invited-friend-summary';
import { MyInviteCode } from '@src/features/social/invite/components/my-invite-code';
import { isInviteDisabledError } from '@src/features/social/invite/domains/invite.error';
import { refreshInvite } from '@src/features/social/invite/queries/invite-cache';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTranslation } from '@src/shared/i18n';
import {
  ActionBar,
  AUTOMATIC_SCROLL_EDGES,
  Box,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  ReadableContent,
  Result,
  Spacing,
  StyledSafeAreaView,
  TintedRefreshControl,
  FriendIllustration,
} from '@src/shared/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { Suspense } from 'react';
import { ScrollView } from 'react-native';

export default function MyInviteScreen() {
  const { t } = useTranslation('invite');
  const queryClient = useQueryClient();
  // 발자국 판·링크·친구 요약이 모두 초대 쿼리를 읽으니 한 번에 새로 고친다
  const [isRefreshing, handleRefresh] = useRefresh(() => refreshInvite(queryClient));

  return (
    <Box flex={1} className="bg-background">
      <Stack.Screen options={{ title: t('myInvite.title') }} />

      {/* 아래 조각은 거의 모두 같은 초대 조회를 읽으므로 실패는 한 번만 알린다. 불러오는 동안은 조각마다 자리를 지킨다 */}
      <QueryErrorBoundary fallback={MyInviteScreen.Error}>
        <ScrollView
          className="flex-1"
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={
            <TintedRefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />
          }
        >
          <StyledSafeAreaView edges={AUTOMATIC_SCROLL_EDGES}>
            <Box className="px-4 pt-2 pb-5">
              <ReadableContent>
                <Suspense fallback={<InviteOffer.Loading />}>
                  <InviteOffer />
                </Suspense>

                <Spacing size={12} />

                <Suspense fallback={<InvitePawPrintBoard.Loading />}>
                  <InvitePawPrintBoard />
                </Suspense>

                <Spacing size={12} />

                {/* 초대한 친구는 다른 조회라 실패해도 나머지를 지우지 않는다 */}
                <QueryErrorBoundary fallback={InvitedFriendSummary.Error}>
                  <Suspense fallback={<InvitedFriendSummary.Loading />}>
                    <InvitedFriendSummary />
                  </Suspense>
                </QueryErrorBoundary>

                <Spacing size={12} />

                <Suspense fallback={<MyInviteCode.Loading />}>
                  <MyInviteCode />
                </Suspense>

                <Spacing size={16} />

                <Suspense fallback={<InviteNotice.Loading />}>
                  <InviteNotice />
                </Suspense>
              </ReadableContent>
            </Box>
          </StyledSafeAreaView>
        </ScrollView>

        <ActionBar>
          <Suspense fallback={<InviteShareActions.Loading />}>
            <InviteShareActions />
          </Suspense>
        </ActionBar>
      </QueryErrorBoundary>
    </Box>
  );
}

/** 초대가 꺼졌으면 다시 시도해도 같아 안내만 하고, 그 밖의 실패는 다시 시도하게 한다 */
function MyInviteScreenError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('invite');

  if (isInviteDisabledError(error)) {
    return (
      <>
        <Box flex={1}>
          <Result
            icon={<FriendIllustration />}
            title={t('myInvite.unavailable.title')}
            description={t('myInvite.unavailable.description')}
          />
        </Box>
        <ActionBar>
          <InviteShareActions.Unavailable />
        </ActionBar>
      </>
    );
  }

  return <QueryErrorFallback title={t('result.loadFailed.title')} reset={reset} />;
}
MyInviteScreen.Error = MyInviteScreenError;
