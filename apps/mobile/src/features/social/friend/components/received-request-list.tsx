import {
  USER_LIST_CONTENT_STYLE,
  UserList,
} from '@src/features/identity/user/components/user-list';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Button,
  HStack,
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
import {
  useAcceptRequestMutationOptions,
  useRejectRequestMutationOptions,
} from '../queries/friend.mutations';
import { useGetReceivedRequestsInfiniteQueryOptions } from '../queries/friend.queries';

export function ReceivedRequestList() {
  const { t } = useTranslation('friend');
  const {
    data: receivedRequests,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery(useGetReceivedRequestsInfiniteQueryOptions());
  const queryClient = useQueryClient();
  const [isRefreshing, handleRefresh] = useRefresh(() => refreshFriends(queryClient));

  const { items: requests, totalCount } = receivedRequests;

  return (
    <InfiniteList
      data={requests}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <ReceivedRequestList.Item request={item} />}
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

function ReceivedRequestListItem({ request }: { request: FriendRequest }) {
  return (
    <UserList.Item
      displayName={request.name ?? request.userTag}
      profileImage={request.profileImage}
      right={<ReceivedRequestList.Actions key={request.id} requestId={request.id} />}
    />
  );
}
ReceivedRequestList.Item = ReceivedRequestListItem;

/** 목록이 행을 재활용해도 처리 중 상태가 다른 요청으로 넘어가지 않게 요청마다 새로 만든다 */
function ReceivedRequestListActions({ requestId }: { requestId: string }) {
  const { t } = useTranslation('friend');
  const accept = useMutation(useAcceptRequestMutationOptions());
  const reject = useMutation(useRejectRequestMutationOptions());
  const isProcessing = accept.isPending || reject.isPending;

  return (
    <HStack gap={8}>
      <Button
        variant="secondary"
        size="sm"
        onPress={() => accept.mutate(requestId)}
        isDisabled={isProcessing}
      >
        {t('list.accept')}
      </Button>
      <Button
        variant="tertiary"
        size="sm"
        onPress={() => reject.mutate(requestId)}
        isDisabled={isProcessing}
      >
        {t('list.reject')}
      </Button>
    </HStack>
  );
}
ReceivedRequestList.Actions = ReceivedRequestListActions;

function ReceivedRequestListLoading() {
  return (
    <UserList.Loading
      ListHeaderComponent={
        <Box className="py-3">
          <TextSkeleton size="b4" className="w-16" />
        </Box>
      }
      right={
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
  const { t } = useTranslation('friend');
  return <Result offsetTop={PILL_TABS_HEIGHT} title={t('list.emptyReceived')} />;
}
ReceivedRequestList.Empty = ReceivedRequestListEmpty;
