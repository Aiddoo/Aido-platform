import {
  UserList,
  useUserListContentStyle,
} from '@src/features/identity/user/components/user-list';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  InfiniteList,
  PILL_TABS_HEIGHT,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  FriendIllustration,
} from '@src/shared/ui';
import { useMutation, useQueryClient, useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Skeleton } from 'heroui-native';

import type { FriendRequest } from '../domains/friend-request.model';
import { refreshFriends } from '../queries/friend-cache';
import { useCancelRequestMutationOptions } from '../queries/friend.mutations';
import { useGetSentRequestsInfiniteQueryOptions } from '../queries/friend.queries';

export function SentRequestList() {
  const {
    data: { items: requests },
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery(useGetSentRequestsInfiniteQueryOptions());
  const queryClient = useQueryClient();
  const [isRefreshing, handleRefresh] = useRefresh(() => refreshFriends(queryClient));
  const contentStyle = useUserListContentStyle({ isEmpty: requests.length === 0 });

  return (
    <InfiniteList
      data={requests}
      keyExtractor={(request) => request.id}
      renderItem={({ item }) => <SentRequestList.Item request={item} />}
      contentContainerStyle={contentStyle}
      ListEmptyComponent={<SentRequestList.Empty />}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      isFetchNextPageError={isFetchNextPageError}
      fetchNextPage={fetchNextPage}
      refreshing={isRefreshing}
      onRefresh={handleRefresh}
    />
  );
}

function SentRequestListItem({ request }: { request: FriendRequest }) {
  const formatUserName = useFormatUserName();

  return (
    <UserList.Item
      displayName={formatUserName(request.name, 'stranger')}
      userTag={request.name == null ? request.userTag : undefined}
      profileImage={request.profileImage}
      // 목록이 행을 재활용해도 취소 중 상태가 다른 요청으로 넘어가지 않게 요청마다 새로 만든다
      actions={<CancelRequestButton key={request.id} requestId={request.id} />}
    />
  );
}
SentRequestList.Item = SentRequestListItem;

function CancelRequestButton({ requestId }: { requestId: string }) {
  const { t } = useTranslation('friend');
  const cancel = useMutation(useCancelRequestMutationOptions());

  return (
    <Button
      variant="tertiary"
      size="sm"
      onPress={() => cancel.mutate(requestId)}
      isDisabled={cancel.isPending}
    >
      {t('search.action.cancel')}
    </Button>
  );
}

function SentRequestListLoading() {
  return <UserList.Loading actions={<Skeleton className="h-9 w-20 rounded-full" />} />;
}
SentRequestList.Loading = SentRequestListLoading;

function SentRequestListError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback reset={reset} offsetTop={PILL_TABS_HEIGHT} />;
}
SentRequestList.Error = SentRequestListError;

function SentRequestListEmpty() {
  const { t } = useTranslation('friend');
  const router = useRouter();
  const findFriends = useNavigationTap(() => router.push('/friends/search'));

  return (
    <Result
      icon={<FriendIllustration />}
      offsetTop={PILL_TABS_HEIGHT}
      title={t('list.emptySent')}
      button={<Result.Button onPress={findFriends}>{t('search.title')}</Result.Button>}
    />
  );
}
SentRequestList.Empty = SentRequestListEmpty;
