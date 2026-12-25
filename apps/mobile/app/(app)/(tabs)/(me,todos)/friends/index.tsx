import { INVITEE_REWARDS } from '@aido/api/vocabulary';
import SearchIcon from '@assets/toolbar-icons/search.png';
import { FriendList } from '@src/features/social/friend/components/friend-list';
import { ReceivedRequestList } from '@src/features/social/friend/components/received-request-list';
import { SentRequestList } from '@src/features/social/friend/components/sent-request-list';
import { useFriendListView } from '@src/features/social/friend/hooks/use-friend-list-params';
import { useReceivedRequestCount } from '@src/features/social/friend/hooks/use-received-request-count';
import {
  FRIEND_LIST_VIEW,
  friendListViewSchema,
} from '@src/features/social/friend/schemas/friend-params.schema';
import { InviteRewardPolicy } from '@src/features/social/invite/domains/invite-reward.model';
import { useIsInviteAvailable } from '@src/features/social/invite/hooks/use-is-invite-available';
import { useOpenMyInvite } from '@src/features/social/invite/hooks/use-open-my-invite';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  PillTabList,
  PillTabTrigger,
  QueryErrorBoundary,
  StyledSafeAreaView,
  ViewTabs,
} from '@src/shared/ui';
import { Stack, useRouter } from 'expo-router';
import { Tabs } from 'heroui-native';
import { Suspense } from 'react';
import { match } from 'ts-pattern';

const SEARCH_ICON = process.env.EXPO_OS === 'ios' ? 'magnifyingglass' : SearchIcon;

export default function FriendsScreen() {
  const { t } = useTranslation('friend');
  const router = useRouter();
  const push = useSingleTap(router.push);
  const [view, setView] = useFriendListView();
  const isInviteAvailable = useIsInviteAvailable();
  const openMyInvite = useOpenMyInvite();
  const receivedRequestCount = useReceivedRequestCount();

  return (
    <StyledSafeAreaView edges={['left', 'right']} className="flex-1 bg-background">
      <Stack.Screen options={{ title: t('screenTitle') }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={SEARCH_ICON}
          accessibilityLabel={t('search.title')}
          onPress={() => push('/friends/search')}
        >
          {t('search.title')}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <ViewTabs
        schema={friendListViewSchema}
        value={view}
        onValueChange={setView}
        className="flex-1 pt-2"
      >
        <PillTabList>
          <PillTabTrigger value={FRIEND_LIST_VIEW.friends}>{t('tabs.friends')}</PillTabTrigger>
          <PillTabTrigger
            value={FRIEND_LIST_VIEW.receiver}
            count={receivedRequestCount === 0 ? undefined : receivedRequestCount}
          >
            {t('tabs.received')}
          </PillTabTrigger>
          <PillTabTrigger value={FRIEND_LIST_VIEW.sender}>{t('tabs.sent')}</PillTabTrigger>
        </PillTabList>

        <Tabs.Content value={view} className="flex-1">
          <Box flex={1} className="px-4">
            {match(view)
              .with(FRIEND_LIST_VIEW.friends, () => (
                <QueryErrorBoundary resetKeys={[view]} fallback={FriendList.Error}>
                  <Suspense fallback={<FriendList.Loading />}>
                    <FriendList
                      onInvite={isInviteAvailable ? (from) => openMyInvite(from) : undefined}
                      inviteWelcomeDays={InviteRewardPolicy.getPremiumDays(INVITEE_REWARDS)}
                    />
                  </Suspense>
                </QueryErrorBoundary>
              ))
              .with(FRIEND_LIST_VIEW.receiver, () => (
                <QueryErrorBoundary resetKeys={[view]} fallback={ReceivedRequestList.Error}>
                  <Suspense fallback={<ReceivedRequestList.Loading />}>
                    <ReceivedRequestList
                      onInvite={isInviteAvailable ? () => openMyInvite('friends_list') : undefined}
                    />
                  </Suspense>
                </QueryErrorBoundary>
              ))
              .with(FRIEND_LIST_VIEW.sender, () => (
                <QueryErrorBoundary resetKeys={[view]} fallback={SentRequestList.Error}>
                  <Suspense fallback={<SentRequestList.Loading />}>
                    <SentRequestList />
                  </Suspense>
                </QueryErrorBoundary>
              ))
              .exhaustive()}
          </Box>
        </Tabs.Content>
      </ViewTabs>
    </StyledSafeAreaView>
  );
}
