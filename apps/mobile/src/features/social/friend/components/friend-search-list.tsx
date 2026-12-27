import { USER_TAG_LENGTH } from '@aido/api/vocabulary';
import {
  UserList,
  useUserListContentStyle,
} from '@src/features/identity/user/components/user-list';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { useInviteEntry } from '@src/features/social/invite/hooks/use-invite-entry';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  CheckIcon,
  HStack,
  InfiniteList,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  Text,
  TextButton,
  VStack,
  SearchIllustration,
} from '@src/shared/ui';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Skeleton } from 'heroui-native';
import { ScrollView, type ScrollViewProps } from 'react-native';
import { match } from 'ts-pattern';

import { type SearchedUser, SearchedUserPolicy } from '../domains/searched-user.model';
import { useFriendLimit } from '../hooks/use-friend-limit';
import { useFriendLimitPrompt } from '../hooks/use-friend-limit-prompt';
import { useFriendSearchTracking } from '../hooks/use-friend-search-tracking';
import {
  useCancelRequestMutationOptions,
  useSendRequestByTagMutationOptions,
} from '../queries/friend.mutations';
import { useGetUserSearchInfiniteQueryOptions } from '../queries/friend.queries';
import { isValidSearchQuery } from '../schemas/friend-request.schema';
import { FriendLimitNotice } from './friend-limit-notice';

const CHECK_ICON_SIZE = 15;

// 검색 중 첫 탭이 키보드를 내리는 데 먹히지 않게 하고, 끌면 키보드가 내려가 아래 결과까지 보인다
const SEARCH_SCROLL_PROPS = {
  contentInsetAdjustmentBehavior: 'automatic',
  keyboardShouldPersistTaps: 'handled',
  keyboardDismissMode: 'on-drag',
} satisfies ScrollViewProps;

interface FriendSearchListProps {
  /** 입력칸의 지금 값 */
  query: string;
  /** 입력이 멈춘 뒤 검색에 쓰는 값. 두 값이 다르면 입력 중이다 */
  settledQuery: string;
}

export function FriendSearchList({ query, settledQuery }: FriendSearchListProps) {
  const normalizedQuery = query.trim();
  const debouncedQuery = settledQuery.trim();
  const isSettled = normalizedQuery === debouncedQuery;
  const options = useGetUserSearchInfiniteQueryOptions({ query: normalizedQuery });
  const search = useInfiniteQuery({
    ...options,
    enabled: options.enabled && isSettled,
    throwOnError: (_error, query) => query.state.data == null,
  });
  useFriendSearchTracking(debouncedQuery);
  const users = search.data ?? [];
  const contentStyle = useUserListContentStyle({ isEmpty: users.length === 0 });

  if (!isValidSearchQuery(normalizedQuery)) {
    return <FriendSearchList.Prompt />;
  }
  if (!isSettled || search.isPending) {
    return <FriendSearchList.Loading />;
  }

  return (
    <InfiniteList
      {...SEARCH_SCROLL_PROPS}
      data={users}
      keyExtractor={(user) => user.id}
      renderItem={({ item }) => <FriendSearchList.Item user={item} />}
      ListEmptyComponent={<FriendSearchList.Empty query={normalizedQuery} />}
      contentContainerStyle={contentStyle}
      hasNextPage={search.hasNextPage}
      isFetchingNextPage={search.isFetchingNextPage}
      isFetchNextPageError={search.isFetchNextPageError}
      fetchNextPage={search.fetchNextPage}
    />
  );
}

function FriendSearchListItem({ user }: { user: SearchedUser }) {
  const formatUserName = useFormatUserName();

  return (
    <UserList.Item
      displayName={formatUserName(user.name, 'stranger')}
      userTag={user.userTag}
      profileImage={user.profileImage}
      // 목록이 행을 재활용해도 처리 중 상태가 다른 사용자로 넘어가지 않게 사용자마다 새로 만든다
      actions={<FriendshipAction key={user.id} user={user} />}
    />
  );
}
FriendSearchList.Item = FriendSearchListItem;

/** 지금 사이를 말하는 줄 끝 자리: 추가, 요청 취소, 이미 친구 */
function FriendshipAction({ user }: { user: SearchedUser }) {
  const { t } = useTranslation('friend');
  const fontScaledSize = useFontScaledSize();
  const promptFriendLimit = useFriendLimitPrompt();
  // 한도 안내는 mutation 단계에 걸어, 검색어를 바꿔 이 행이 내려간 뒤에 실패해도 뜬다
  const sendRequest = useMutation({
    ...useSendRequestByTagMutationOptions(),
    onError: promptFriendLimit,
  });
  const cancelRequest = useMutation(useCancelRequestMutationOptions());
  const isProcessing = sendRequest.isPending || cancelRequest.isPending;
  const checkIconSize = fontScaledSize(CHECK_ICON_SIZE);

  return match(SearchedUserPolicy.getRequestState(user))
    .with('friend', () => (
      <HStack gap={4} align="center" className="min-h-9">
        <CheckIcon width={checkIconSize} height={checkIconSize} colorClassName="text-muted" />
        <Text size="b3" weight="semibold" color="muted">
          {t('search.alreadyFriend')}
        </Text>
      </HStack>
    ))
    .with('pending', () => (
      <Button
        variant="tertiary"
        size="sm"
        isDisabled={isProcessing}
        onPress={() => cancelRequest.mutate(user.id)}
      >
        {t('search.action.cancel')}
      </Button>
    ))
    .with('none', () => (
      <Button
        variant="secondary"
        size="sm"
        isDisabled={isProcessing}
        onPress={() => sendRequest.mutate(user.userTag)}
      >
        {t('search.action.add')}
      </Button>
    ))
    .exhaustive();
}

function FriendSearchListLoading() {
  return (
    <UserList.Loading
      hasSubtitle
      actions={<Skeleton className="h-9 w-14 rounded-full" />}
      scrollProps={SEARCH_SCROLL_PROPS}
    />
  );
}
FriendSearchList.Loading = FriendSearchListLoading;

function FriendSearchListError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['friend', 'common']);

  return (
    <ScrollView className="flex-1" {...SEARCH_SCROLL_PROPS}>
      <QueryErrorFallback placement="inline" title={t('friend:search.loadError')} reset={reset} />
    </ScrollView>
  );
}
FriendSearchList.Error = FriendSearchListError;

function FriendSearchListEmpty({ query }: { query: string }) {
  const { t } = useTranslation('friend');

  return (
    <Result
      icon={<SearchIllustration size="block" />}
      placement="inline"
      title={t('search.empty.noResults', { query })}
      button={<OtherWaysToAdd />}
    />
  );
}
FriendSearchList.Empty = FriendSearchListEmpty;

/** 자리가 다 찼으면 찾기 전에 늘리는 길부터 보인다 */
function FriendSearchListPrompt() {
  const { t } = useTranslation('friend');
  const { isReached } = useFriendLimit();

  return (
    <ScrollView className="flex-1" {...SEARCH_SCROLL_PROPS}>
      {isReached ? (
        <FriendLimitNotice inviteEntry="friend_limit_dialog" className="rounded-3xl bg-surface" />
      ) : (
        <Result
          icon={<SearchIllustration size="block" />}
          placement="inline"
          title={t('search.empty.prompt')}
          description={t('search.empty.tagHint', { count: USER_TAG_LENGTH })}
          button={<OtherWaysToAdd />}
        />
      )}
    </ScrollView>
  );
}
FriendSearchList.Prompt = FriendSearchListPrompt;

/** 검색으로 못 찾았을 때 친구를 더하는 다른 길 */
function OtherWaysToAdd() {
  const { t } = useTranslation(['friend', 'invite']);
  const router = useRouter();
  const openAddFriend = useNavigationTap(() => router.navigate('/friends/add'));
  const openInvite = useInviteEntry('friend_search');

  return (
    <VStack align="center" gap={12}>
      <Result.Button onPress={openAddFriend}>{t('friend:search.empty.addByTag')}</Result.Button>
      {openInvite != null && (
        <TextButton className="self-center" onPress={openInvite}>
          {t('invite:entry.inviteFriends')}
        </TextButton>
      )}
    </VStack>
  );
}
