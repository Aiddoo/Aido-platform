import {
  UserList,
  useUserListContentStyle,
} from '@src/features/identity/user/components/user-list';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { useInviteEntry } from '@src/features/social/invite/hooks/use-invite-entry';
import { useGetInviteAvailabilityQueryOptions } from '@src/features/social/invite/queries/invite.queries';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  HStack,
  InfiniteList,
  PILL_TABS_HEIGHT,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  FriendIllustration,
} from '@src/shared/ui';
import {
  useMutation,
  usePrefetchQuery,
  useQueryClient,
  useSuspenseInfiniteQuery,
} from '@tanstack/react-query';
import { Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';

import type { FriendRequest } from '../domains/friend-request.model';
import { refreshFriends } from '../queries/friend-cache';
import {
  useAcceptRequestMutationOptions,
  useRejectRequestMutationOptions,
} from '../queries/friend.mutations';
import { useGetReceivedRequestsInfiniteQueryOptions } from '../queries/friend.queries';

export function ReceivedRequestList() {
  // 빈 안내가 초대를 권할지 목록과 함께 받아 두어, 뜬 뒤에 모양이 바뀌지 않게 한다
  usePrefetchQuery(useGetInviteAvailabilityQueryOptions());
  const {
    data: { items: requests },
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery(useGetReceivedRequestsInfiniteQueryOptions());
  const queryClient = useQueryClient();
  const [isRefreshing, handleRefresh] = useRefresh(() => refreshFriends(queryClient));
  const contentStyle = useUserListContentStyle({ isEmpty: requests.length === 0 });

  return (
    <InfiniteList
      data={requests}
      keyExtractor={(request) => request.id}
      renderItem={({ item }) => <ReceivedRequestList.Item request={item} />}
      contentContainerStyle={contentStyle}
      ListEmptyComponent={<ReceivedRequestList.Empty />}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      isFetchNextPageError={isFetchNextPageError}
      fetchNextPage={fetchNextPage}
      refreshing={isRefreshing}
      onRefresh={handleRefresh}
    />
  );
}

interface ReceivedRequestListItemProps extends Omit<
  ComponentProps<typeof UserList.Item>,
  'displayName' | 'profileImage' | 'actions'
> {
  request: FriendRequest;
}

/** 할 일 화면의 받은 요청 시트도 같은 줄을 쓴다 */
function ReceivedRequestListItem({ request, ...props }: ReceivedRequestListItemProps) {
  const formatUserName = useFormatUserName();

  return (
    <UserList.Item
      {...props}
      displayName={formatUserName(request.name, 'stranger')}
      userTag={request.name == null ? request.userTag : undefined}
      profileImage={request.profileImage}
      // 목록이 행을 재활용해도 처리 중 상태가 다른 요청으로 넘어가지 않게 요청마다 새로 만든다
      actions={<RequestAnswerButtons key={request.id} requestId={request.id} />}
    />
  );
}
ReceivedRequestList.Item = ReceivedRequestListItem;

function RequestAnswerButtons({ requestId }: { requestId: string }) {
  const { t } = useTranslation('friend');
  const accept = useMutation(useAcceptRequestMutationOptions());
  const reject = useMutation(useRejectRequestMutationOptions());
  const isProcessing = accept.isPending || reject.isPending;

  return (
    <HStack gap={8}>
      <Button
        variant="tertiary"
        size="sm"
        onPress={() => reject.mutate(requestId)}
        isDisabled={isProcessing}
      >
        {t('list.reject')}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        onPress={() => accept.mutate(requestId)}
        isDisabled={isProcessing}
      >
        {t('list.accept')}
      </Button>
    </HStack>
  );
}

function ReceivedRequestListLoading() {
  return (
    <UserList.Loading
      actions={
        <HStack gap={8}>
          <Skeleton className="h-9 w-14 rounded-full" />
          <Skeleton className="h-9 w-14 rounded-full" />
        </HStack>
      }
    />
  );
}
ReceivedRequestList.Loading = ReceivedRequestListLoading;

function ReceivedRequestListError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback reset={reset} offsetTop={PILL_TABS_HEIGHT} />;
}
ReceivedRequestList.Error = ReceivedRequestListError;

function ReceivedRequestListEmpty() {
  const { t } = useTranslation(['friend', 'invite']);
  const openInvite = useInviteEntry('friends_list');

  return (
    <Result
      icon={<FriendIllustration />}
      offsetTop={PILL_TABS_HEIGHT}
      title={t('friend:list.emptyReceived')}
      button={
        openInvite == null ? undefined : (
          <Result.Button onPress={openInvite}>{t('invite:entry.inviteFriends')}</Result.Button>
        )
      }
    />
  );
}
ReceivedRequestList.Empty = ReceivedRequestListEmpty;
