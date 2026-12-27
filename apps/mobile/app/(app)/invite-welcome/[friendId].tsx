import { FriendNewsNotice } from '@src/features/notification/components/friend-news-notice';
import { InviteWelcome } from '@src/features/social/invite/components/invite-welcome';
import { InviteRedemptionPolicy } from '@src/features/social/invite/domains/invite-redemption.model';
import { useRedemptionResult } from '@src/features/social/invite/hooks/use-redemption-result';
import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import {
  ActionBar,
  AUTOMATIC_SCROLL_EDGES,
  Box,
  Button,
  QueryErrorBoundary,
  ReadableContent,
  Spacing,
  STACK_CLOSE_ICON,
  StyledSafeAreaView,
  TextButton,
} from '@src/shared/ui';
import { Stack } from 'expo-router';
import { Suspense, useEffect } from 'react';
import { ScrollView } from 'react-native';

export default function InviteWelcomeScreen() {
  const { t } = useTranslation(['invite', 'common']);
  const redemption = useRedemptionResult();
  const close = useGoBack({ fallbackHref: '/feed' });
  const leaveTo = useSingleTap(dismissToTab);

  // 앱을 다시 켰거나 형식이 틀린 링크로 열려 보여 줄 결과가 없으면 바로 닫는다
  useEffect(() => {
    if (redemption == null) {
      close();
    }
  }, [redemption, close]);

  if (redemption == null) {
    return null;
  }

  return (
    <Box flex={1} className="bg-background" testID="invite-welcome-sheet">
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={STACK_CLOSE_ICON}
          accessibilityLabel={t('common:actions.close')}
          onPress={close}
        />
      </Stack.Toolbar>

      <ScrollView className="flex-1" contentInsetAdjustmentBehavior="automatic">
        <StyledSafeAreaView edges={AUTOMATIC_SCROLL_EDGES}>
          <Box className="px-4 pt-5 pb-5">
            <ReadableContent>
              <QueryErrorBoundary fallback={InviteWelcome.Error}>
                {/* 수락 mutation이 내 정보를 이미 받아 캐시에서 바로 그린다. 기다릴 일이 거의 없어 자리를 잡지 않는다 */}
                <Suspense fallback={null}>
                  <InviteWelcome redemption={redemption} />
                </Suspense>
              </QueryErrorBoundary>

              <Spacing size={12} />

              <FriendNewsNotice />
            </ReadableContent>
          </Box>
        </StyledSafeAreaView>
      </ScrollView>

      <ActionBar>
        <Button onPress={() => leaveTo({ pathname: '/feed', params: { action: 'add-todo' } })}>
          {t('welcome.createFirstTodo')}
        </Button>

        {/* 요청만 보냈으면 아직 볼 수 있는 친구 할 일이 없다 */}
        {InviteRedemptionPolicy.isFriendRequestOnly(redemption) ? (
          <TextButton testID="invite-welcome-later" className="self-center" onPress={close}>
            {t('welcome.later')}
          </TextButton>
        ) : (
          <TextButton
            testID="invite-welcome-open-friend-feed"
            className="self-center"
            onPress={() =>
              leaveTo({ pathname: '/feed', params: { friendId: redemption.inviter.userId } })
            }
          >
            {t('welcome.openFriendFeed')}
          </TextButton>
        )}
      </ActionBar>
    </Box>
  );
}
