import { INVITEE_REWARDS } from '@aido/api/vocabulary';
import CheckIcon from '@assets/toolbar-icons/check.png';
import EditIcon from '@assets/toolbar-icons/edit.png';
import SearchIcon from '@assets/toolbar-icons/search.png';
import { FriendList } from '@src/features/social/friend/components/friend-list';
import { ReceivedRequestList } from '@src/features/social/friend/components/received-request-list';
import { SentRequestList } from '@src/features/social/friend/components/sent-request-list';
import {
  useFriendListIsEditing,
  useFriendListView,
} from '@src/features/social/friend/hooks/use-friend-list-params';
import { useGetHasFriendsInfiniteQueryOptions } from '@src/features/social/friend/queries/friend.queries';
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
  LineTabTrigger,
  QueryErrorBoundary,
  StyledSafeAreaView,
  ViewTabs,
} from '@src/shared/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';
import { Tabs } from 'heroui-native';
import { Suspense } from 'react';
import { match } from 'ts-pattern';

const SEARCH_ICON = process.env.EXPO_OS === 'ios' ? 'magnifyingglass' : SearchIcon;
/** iOS는 글자 버튼(편집/완료), Android 툴바는 글자를 그리지 않아 아이콘을 쓴다. */
const EDIT_ICON = process.env.EXPO_OS === 'ios' ? undefined : EditIcon;
const DONE_ICON = process.env.EXPO_OS === 'ios' ? undefined : CheckIcon;

export default function FriendsScreen() {
  const router = useRouter();
  const pushOnce = useSingleTap(router.push);

  const { t } = useTranslation(['friend', 'common']);
  const [view, setView] = useFriendListView();
  const [isEditing, setIsEditing] = useFriendListIsEditing();
  const { data: hasFriends = false } = useInfiniteQuery(useGetHasFriendsInfiniteQueryOptions());
  const isInviteAvailable = useIsInviteAvailable();
  const openMyInvite = useOpenMyInvite();

  return (
    <StyledSafeAreaView edges={['left', 'right']} className="flex-1 bg-white">
      <Stack.Screen options={{ title: t('screenTitle') }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={SEARCH_ICON}
          accessibilityLabel={t('search.title')}
          onPress={() => pushOnce('/friends/search')}
        >
          {t('search.title')}
        </Stack.Toolbar.Button>
        <Stack.Toolbar.Button
          hidden={view !== FRIEND_LIST_VIEW.friends || !hasFriends}
          icon={isEditing ? DONE_ICON : EDIT_ICON}
          accessibilityLabel={isEditing ? t('common:actions.done') : t('list.edit')}
          onPress={() => setIsEditing(!isEditing)}
        >
          {isEditing ? t('common:actions.done') : t('list.edit')}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <ViewTabs
        schema={friendListViewSchema}
        value={view}
        onValueChange={setView}
        variant="secondary"
        className="flex-1"
      >
        <Tabs.List className="w-full border-b border-gray-2">
          <Tabs.Indicator className="h-[2px]" />

          <LineTabTrigger value={FRIEND_LIST_VIEW.friends}>{t('tabs.friends')}</LineTabTrigger>
          <LineTabTrigger value={FRIEND_LIST_VIEW.receiver}>{t('tabs.received')}</LineTabTrigger>
          <LineTabTrigger value={FRIEND_LIST_VIEW.sender}>{t('tabs.sent')}</LineTabTrigger>
        </Tabs.List>

        <Tabs.Content value={view} className="flex-1">
          <Box flex={1} px={16}>
            {match(view)
              .with(FRIEND_LIST_VIEW.friends, () => (
                <QueryErrorBoundary resetKeys={[view]} fallback={FriendList.Error}>
                  <Suspense fallback={<FriendList.Loading />}>
                    <FriendList
                      onInvite={isInviteAvailable ? () => openMyInvite('friends_empty') : undefined}
                      inviteWelcomeDays={InviteRewardPolicy.getPremiumDays(INVITEE_REWARDS)}
                    />
                  </Suspense>
                </QueryErrorBoundary>
              ))
              .with(FRIEND_LIST_VIEW.receiver, () => (
                <QueryErrorBoundary resetKeys={[view]} fallback={ReceivedRequestList.Error}>
                  <Suspense fallback={<ReceivedRequestList.Loading />}>
                    <ReceivedRequestList />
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
