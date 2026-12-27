import {
  UserList,
  useUserListContentStyle,
} from '@src/features/identity/user/components/user-list';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { formatYearAwareDateLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  InfiniteList,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  useConfirmBottomSheet,
  FriendIllustration,
} from '@src/shared/ui';
import { useMutation, useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { Skeleton } from 'heroui-native';

import type { BlockedUser } from '../domains/user-block.model';
import { useUnblockUserMutationOptions } from '../queries/moderation.mutations';
import { useGetBlockedUsersInfiniteQueryOptions } from '../queries/moderation.queries';

const LOADING_ROW_COUNT = 6;

/** 내가 차단한 사용자. 최근에 차단한 순서로 서버가 준 그대로 보여 준다 */
export function BlockedUserList() {
  const {
    data: { blockedUsers },
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    refetch,
  } = useSuspenseInfiniteQuery(useGetBlockedUsersInfiniteQueryOptions());
  const [isRefreshing, handleRefresh] = useRefresh(refetch);
  const contentStyle = useUserListContentStyle({ isEmpty: blockedUsers.length === 0 });

  return (
    <InfiniteList
      data={blockedUsers}
      keyExtractor={(blockedUser) => blockedUser.id}
      renderItem={({ item }) => <BlockedUserList.Item blockedUser={item} />}
      contentContainerStyle={contentStyle}
      ListEmptyComponent={<BlockedUserList.Empty />}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      isFetchNextPageError={isFetchNextPageError}
      fetchNextPage={fetchNextPage}
      refreshing={isRefreshing}
      onRefresh={handleRefresh}
    />
  );
}

function BlockedUserListItem({ blockedUser }: { blockedUser: BlockedUser }) {
  const { t } = useTranslation('moderation');
  const formatUserName = useFormatUserName();
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const displayName = formatUserName(blockedUser.name, 'stranger');

  return (
    <UserList.Item
      displayName={displayName}
      userTag={blockedUser.userTag}
      subtitle={t('blockedUsers.subtitle', {
        date: formatYearAwareDateLabel(blockedUser.blockedAt, todayKey, dateFormatContext),
      })}
      profileImage={blockedUser.profileImage}
      actions={
        <BlockedUserList.UnblockButton
          key={blockedUser.id}
          userId={blockedUser.id}
          displayName={displayName}
        />
      }
    />
  );
}
BlockedUserList.Item = BlockedUserListItem;

/** 목록이 행을 재활용해도 해제 중 상태가 다른 사용자로 넘어가지 않게 사용자마다 새로 만든다 */
function BlockedUserListUnblockButton({
  userId,
  displayName,
}: {
  userId: string;
  displayName: string;
}) {
  const { t } = useTranslation(['moderation', 'common']);
  const confirmBottomSheet = useConfirmBottomSheet();
  const unblockUser = useMutation(useUnblockUserMutationOptions());

  const handleUnblock = async () => {
    await confirmBottomSheet.openAsync({
      title: t('moderation:unblock.confirmTitle', { name: displayName }),
      description: t('moderation:unblock.confirmDescription'),
      confirmLabel: t('moderation:unblock.confirm'),
      cancelLabel: t('common:actions.cancel'),
      confirmTestID: 'blocked-user-unblock-confirm',
      onConfirm: () => unblockUser.mutateAsync({ userId, displayName }),
    });
  };

  return (
    <Button
      variant="tertiary"
      size="sm"
      isLoading={unblockUser.isPending}
      onPress={handleUnblock}
      testID={`blocked-user-unblock-${userId}`}
    >
      {t('moderation:unblock.action')}
    </Button>
  );
}
BlockedUserList.UnblockButton = BlockedUserListUnblockButton;

function BlockedUserListLoading() {
  return (
    <UserList.Loading
      hasSubtitle
      rows={LOADING_ROW_COUNT}
      actions={<Skeleton className="h-9 w-18 rounded-full" />}
    />
  );
}
BlockedUserList.Loading = BlockedUserListLoading;

function BlockedUserListError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback reset={reset} />;
}
BlockedUserList.Error = BlockedUserListError;

function BlockedUserListEmpty() {
  const { t } = useTranslation('moderation');

  return (
    <Result
      icon={<FriendIllustration />}
      title={t('blockedUsers.emptyTitle')}
      description={t('blockedUsers.emptyDescription')}
      testID="blocked-users-empty"
    />
  );
}
BlockedUserList.Empty = BlockedUserListEmpty;
