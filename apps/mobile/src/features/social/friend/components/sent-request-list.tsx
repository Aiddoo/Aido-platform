import {
  USER_LIST_CONTENT_STYLE,
  UserList,
} from '@src/features/identity/user/components/user-list';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Button,
  InfiniteList,
  PILL_TABS_HEIGHT,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  Text,
  TextSkeleton,
} from '@src/shared/ui';
import { useMutation, useQueryClient, useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { Skeleton } from 'heroui-native';

import type { FriendRequest } from '../domains/friend-request.model';
import { refreshFriends } from '../queries/friend-cache';
import { useCancelRequestMutationOptions } from '../queries/friend.mutations';
import { useGetSentRequestsInfiniteQueryOptions } from '../queries/friend.queries';

export function SentRequestList() {
  const { t } = useTranslation('friend');
  const {
    data: sentRequests,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery(useGetSentRequestsInfiniteQueryOptions());
  const queryClient = useQueryClient();
  const [isRefreshing, handleRefresh] = useRefresh(() => refreshFriends(queryClient));

  const { items: requests, totalCount } = sentRequests;

  return (
    <InfiniteList
      data={requests}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <SentRequestList.Item request={item} />}
      contentContainerStyle={USER_LIST_CONTENT_STYLE}
      ListHeaderComponent={
        totalCount > 0 ? (
          <Box className="py-3">
            <Text size="b4" color="muted">
              {t('list.requestCount', { count: totalCount })}
            </Text>
          </Box>
        ) : undefined
      }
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
  return (
    <UserList.Item
      displayName={request.name ?? request.userTag}
      profileImage={request.profileImage}
      right={<SentRequestList.CancelButton key={request.id} requestId={request.id} />}
    />
  );
}
SentRequestList.Item = SentRequestListItem;

/** 목록이 행을 재활용해도 취소 중 상태가 다른 요청으로 넘어가지 않게 요청마다 새로 만든다 */
function SentRequestListCancelButton({ requestId }: { requestId: string }) {
  const { t } = useTranslation('common');
  const cancel = useMutation(useCancelRequestMutationOptions());

  return (
    <Button
      variant="tertiary"
      size="sm"
      onPress={() => cancel.mutate(requestId)}
      isDisabled={cancel.isPending}
    >
      {t('actions.cancel')}
    </Button>
  );
}
SentRequestList.CancelButton = SentRequestListCancelButton;

function SentRequestListLoading() {
  return (
    <UserList.Loading
      ListHeaderComponent={
        <Box className="py-3">
          <TextSkeleton size="b4" className="w-16" />
        </Box>
      }
      right={<Skeleton className="h-9 w-14 rounded-full" />}
    />
  );
}
SentRequestList.Loading = SentRequestListLoading;

function SentRequestListError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback reset={reset} offsetTop={PILL_TABS_HEIGHT} />;
}
SentRequestList.Error = SentRequestListError;

function SentRequestListEmpty() {
  const { t } = useTranslation('friend');
  return <Result offsetTop={PILL_TABS_HEIGHT} title={t('list.emptySent')} />;
}
SentRequestList.Empty = SentRequestListEmpty;
