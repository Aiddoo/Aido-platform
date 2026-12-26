import type { RedemptionStatus } from '@aido/api/vocabulary';
import {
  UserList,
  useUserListContentStyle,
} from '@src/features/identity/user/components/user-list';
import { NudgeAvailabilityPolicy } from '@src/shared/domains/nudge-availability.model';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTranslation } from '@src/shared/i18n';
import {
  InfiniteList,
  PILL_TABS_HEIGHT,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  FriendIllustration,
} from '@src/shared/ui';
import { useQueryClient, useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { ComponentProps, ReactElement } from 'react';

import { type InvitedFriend, InvitedFriendPolicy } from '../domains/invited-friend.model';
import { refreshInvite } from '../queries/invite-cache';
import { useGetInvitedFriendsInfiniteQueryOptions } from '../queries/invite.queries';
import { InvitedFriendRow } from './invited-friend-row';

interface InvitedFriendListProps {
  /** 이 상태의 친구만 보여 준다. 없으면 전체다 */
  status?: RedemptionStatus;
  /** 보기마다 안내가 달라 화면이 고른 `InvitedFriendList.Empty`를 넘긴다 */
  ListEmptyComponent: ReactElement;
}

/** 내가 초대한 친구 전체. 늘어날 수 있어 친구 목록과 같은 무한 스크롤 FlashList를 쓴다 */
export function InvitedFriendList({ status, ListEmptyComponent }: InvitedFriendListProps) {
  const queryClient = useQueryClient();
  const now = useMinuteNow();
  const {
    data: invitedFriends,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = useSuspenseInfiniteQuery(useGetInvitedFriendsInfiniteQueryOptions({ status }));
  // 발자국 요약(탭 숫자)과 목록을 함께 새로 고친다
  const [isRefreshing, handleRefresh] = useRefresh(() => refreshInvite(queryClient));
  const contentStyle = useUserListContentStyle({ isEmpty: invitedFriends.length === 0 });

  return (
    <InfiniteList
      data={invitedFriends}
      keyExtractor={keyExtractor}
      renderItem={({ item }) => (
        <InvitedFriendRow
          friend={item}
          nudgeState={NudgeAvailabilityPolicy.getState(item.remindNudgeAvailability, now)}
          daysUntilExpiry={InvitedFriendPolicy.findDaysUntilExpiry(item, now)}
        />
      )}
      contentContainerStyle={contentStyle}
      ListEmptyComponent={ListEmptyComponent}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      isFetchNextPageError={isFetchNextPageError}
      fetchNextPage={fetchNextPage}
      refreshing={isRefreshing}
      onRefresh={handleRefresh}
    />
  );
}

function keyExtractor(friend: InvitedFriend) {
  return friend.id;
}

function InvitedFriendListLoading() {
  return <UserList.Loading rows={4} hasSubtitle />;
}
InvitedFriendList.Loading = InvitedFriendListLoading;

function InvitedFriendListError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback reset={reset} offsetTop={PILL_TABS_HEIGHT} />;
}
InvitedFriendList.Error = InvitedFriendListError;

function InvitedFriendListEmpty(props: Partial<ComponentProps<typeof Result>>) {
  const { t } = useTranslation('invite');

  return (
    <Result
      icon={<FriendIllustration />}
      title={t('friendList.emptyTitle')}
      description={t('friendList.emptyDescription')}
      button={<InviteFriendsButton />}
      {...props}
    />
  );
}
InvitedFriendList.Empty = InvitedFriendListEmpty;

function InviteFriendsButton() {
  const { t } = useTranslation('invite');
  const router = useRouter();
  const openInvite = useNavigationTap(() => router.navigate('/friends/invite'));

  return <Result.Button onPress={openInvite}>{t('entry.inviteFriends')}</Result.Button>;
}
