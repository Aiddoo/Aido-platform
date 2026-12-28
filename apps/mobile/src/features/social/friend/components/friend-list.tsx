import { INVITEE_REWARDS } from '@aido/api/vocabulary';
import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import {
  UserList,
  useUserListContentStyle,
} from '@src/features/identity/user/components/user-list';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { InviteRewardPolicy } from '@src/features/social/invite/domains/invite-reward.model';
import { useInviteEntry } from '@src/features/social/invite/hooks/use-invite-entry';
import { useGetInviteAvailabilityQueryOptions } from '@src/features/social/invite/queries/invite.queries';
import {
  type ModerationAction,
  ModerationMenu,
} from '@src/features/social/moderation/components/moderation-menu';
import { createProfileReportTarget } from '@src/features/social/moderation/domains/user-report.model';
import { RemindNudgeButton } from '@src/features/social/nudge/components/remind-nudge-button';
import { useExplainSentNudge } from '@src/features/social/nudge/hooks/use-explain-sent-nudge';
import { useSendRemindNudgeMutationOptions } from '@src/features/social/nudge/queries/todo-nudge.mutations';
import { ANIMATION } from '@src/shared/constants/animation';
import {
  NudgeAvailabilityPolicy,
  type NudgeAvailabilityState,
} from '@src/shared/domains/nudge-availability.model';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useMoveItemActions } from '@src/shared/hooks/use-move-item-actions';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import {
  DRAG_PRESS_DELAY_MS,
  type MovedPosition,
  type MoveOffset,
  useReorderableList,
} from '@src/shared/hooks/use-reorderable-list';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Button,
  FriendIllustration,
  HStack,
  IconButton,
  InfiniteListFooter,
  LiftedRow,
  ListRow,
  MenuIcon,
  MoreIcon,
  PILL_TABS_HEIGHT,
  PlusIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  Text,
  TextButton,
  TextSkeleton,
  TintedRefreshControl,
  useConfirmBottomSheet,
  useFetchNextPage,
  VStack,
  useOpenSheet,
} from '@src/shared/ui';
import { getAccessibilityActionProps } from '@src/shared/utils/accessibility-actions';
import {
  useMutation,
  usePrefetchQuery,
  useQueryClient,
  useSuspenseInfiniteQuery,
} from '@tanstack/react-query';
import { Link, useRouter } from 'expo-router';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ReactNode } from 'react';
import Animated, { FadeIn } from 'react-native-reanimated';
import ReorderableList, { useIsActive, useReorderableDrag } from 'react-native-reorderable-list';
import { match } from 'ts-pattern';

import type { FriendUser } from '../domains/friend.model';
import { useFriendLimit } from '../hooks/use-friend-limit';
import { useFriendListIsEditing } from '../hooks/use-friend-list-params';
import { refreshFriends } from '../queries/friend-cache';
import {
  useRemoveFriendMutationOptions,
  useReorderFriendMutationOptions,
} from '../queries/friend.mutations';
import { useGetFriendsInfiniteQueryOptions } from '../queries/friend.queries';
import { FriendLimitNotice } from './friend-limit-notice';

const MORE_ICON_SIZE = 20;
const HANDLE_ICON_SIZE = 20;
const PLUS_ICON_SIZE = 24;

export function FriendList() {
  // 빈 안내가 초대를 권할지 목록과 함께 받아 두어, 뜬 뒤에 모양이 바뀌지 않게 한다
  usePrefetchQuery(useGetInviteAvailabilityQueryOptions());
  const {
    data: { items: friends, totalCount },
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    dataUpdatedAt,
  } = useSuspenseInfiniteQuery(useGetFriendsInfiniteQueryOptions());
  const { fetchOnEndReached, retry } = useFetchNextPage({
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  });
  // `useMutation`이 주는 객체는 렌더마다 새것이라 통째로 쓰면 옮기는 함수를 받는 모든 줄이 다시 그려진다
  const {
    mutate: reorderFriend,
    isPending: isReordering,
    error: reorderError,
  } = useMutation(useReorderFriendMutationOptions());
  const removeFriend = useConfirmRemoveFriend();
  const [isEditing] = useFriendListIsEditing();
  const queryClient = useQueryClient();
  const [isRefreshing, handleRefresh] = useRefresh(() => refreshFriends(queryClient));
  const isEmpty = friends.length === 0;
  const contentStyle = useUserListContentStyle({ isEmpty });
  const now = useMinuteNow();

  const { moveItem, ...reorderableList } = useReorderableList({
    items: friends,
    updatedAt: dataUpdatedAt,
    isPending: isReordering,
    error: reorderError,
    getItemId: (friend) => friend.followId,
    onReorder: ({ instruction: { movedId, targetId: targetFollowId, position } }) => {
      reorderFriend({
        followId: movedId,
        input: { targetFollowId, position },
      });
    },
  });

  return (
    <ReorderableList
      {...reorderableList}
      keyExtractor={(friend) => friend.followId}
      // 마지막 친구를 지운 뒤에도 편집을 끝낼 수 있어야 한다
      ListHeaderComponent={
        !isEmpty || isEditing ? <FriendList.Header totalCount={totalCount} /> : undefined
      }
      extraData={isEditing}
      renderItem={({ item: friend, index }) =>
        isEditing ? (
          <FriendList.EditableItem
            friend={friend}
            isFirst={index === 0}
            isLast={index === friends.length - 1}
            onMove={moveItem}
            onDelete={removeFriend}
          />
        ) : (
          <FriendList.Item
            friend={friend}
            nudgeState={NudgeAvailabilityPolicy.getState(friend.remindNudgeAvailability, now)}
          />
        )
      }
      ListEmptyComponent={<FriendList.Empty />}
      ListFooterComponent={
        <>
          <InfiniteListFooter
            isFetchingNextPage={isFetchingNextPage}
            isFetchNextPageError={isFetchNextPageError}
            onRetry={retry}
          />
          {!isEmpty && !hasNextPage && <FriendList.Footer />}
        </>
      }
      onEndReached={fetchOnEndReached}
      onEndReachedThreshold={0.5}
      refreshControl={<TintedRefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />}
      style={{ flex: 1 }}
      contentContainerStyle={contentStyle}
    />
  );
}

/** 콕 상태마다 하는 일. 할 일이 없는 친구에게는 바로 보내고, 있는 친구는 그 하루를 열어 고르게 한다 */
function useNudgeFriend() {
  const router = useRouter();
  const explainSentNudge = useExplainSentNudge();
  const { mutate: sendRemindNudge } = useMutation(useSendRemindNudgeMutationOptions());

  return (friend: FriendUser, state: NudgeAvailabilityState) =>
    match(state)
      .with('AVAILABLE', () => sendRemindNudge({ receiverId: friend.id }))
      .with('SENT', () => explainSentNudge(friend.remindNudgeAvailability))
      .with('UNAVAILABLE', () =>
        router.navigate({ pathname: '/feed', params: { friendId: friend.id } }),
      )
      .exhaustive();
}

interface FriendRemovalTarget {
  userId: string;
  displayName: string;
}

/** 행이 띄운 확인 시트는 낙관적으로 빠지는 행과 함께 내려가므로 행보다 오래 사는 목록이 띄운다 */
function useConfirmRemoveFriend() {
  const { t } = useTranslation(['common', 'friend']);
  const confirmBottomSheet = useConfirmBottomSheet();
  const { mutateAsync: removeFriend } = useMutation(useRemoveFriendMutationOptions());

  return async ({ userId, displayName }: FriendRemovalTarget) => {
    await confirmBottomSheet.openAsync({
      title: t('friend:deleteDialog.title', { name: displayName }),
      description: t('friend:deleteDialog.description'),
      confirmLabel: t('common:actions.delete'),
      confirmVariant: 'danger',
      confirmTestID: 'friend-delete-confirm',
      cancelLabel: t('common:actions.cancel'),
      onConfirm: () => removeFriend(userId),
    });
  };
}

function FriendListHeader({ totalCount }: { totalCount: number }) {
  const { t } = useTranslation(['friend', 'common']);
  const [isEditing, setIsEditing] = useFriendListIsEditing();
  const { limit } = useFriendLimit();

  return (
    <HStack align="center" justify="between" className="min-h-11 pr-4 pl-4.5">
      <Text size="b4" weight="bold" color="muted" className="tabular-nums">
        {limit == null
          ? t('list.countValue', { count: totalCount })
          : t('list.countWithLimit', { count: totalCount, limit })}
      </Text>
      <TextButton onPress={() => setIsEditing(!isEditing)}>
        {isEditing ? t('common:actions.done') : t('list.edit')}
      </TextButton>
    </HStack>
  );
}
FriendList.Header = FriendListHeader;

interface FriendListItemProps {
  friend: FriendUser;
  /** 목록이 한 번 읽은 지금으로 정한 상태. 줄마다 시각을 구독하지 않는다 */
  nudgeState: NudgeAvailabilityState;
}

/** 누르면 그 친구의 하루가 열린다. 끝의 발바닥과 더 보기는 따로 눌린다 */
function FriendListItem({ friend, nudgeState }: FriendListItemProps) {
  const formatUserName = useFormatUserName();
  const { t } = useTranslation(['friend', 'moderation']);
  const fontScaledSize = useFontScaledSize();
  const nudge = useSingleTap(useNudgeFriend());
  const openMenu = useNavigationTap(useOpenFriendMenu());
  const displayName = formatUserName(friend.name, 'friend');
  const iconSize = fontScaledSize(MORE_ICON_SIZE);

  return (
    <HStack align="center" className="pr-1">
      <Box className="flex-1">
        <FriendList.Link friend={friend} onNudge={() => nudge(friend, nudgeState)}>
          <UserList.Item
            displayName={displayName}
            profileImage={friend.profileImage}
            className="pr-1"
          />
        </FriendList.Link>
      </Box>
      <RemindNudgeButton
        name={displayName}
        state={nudgeState}
        onPress={() => nudge(friend, nudgeState)}
      />
      <IconButton
        accessibilityLabel={t('moderation:menu.moreFor', { name: displayName })}
        icon={<MoreIcon width={iconSize} height={iconSize} colorClassName="text-muted" />}
        onPress={() => openMenu({ id: friend.id, displayName, profileImage: friend.profileImage })}
      />
    </HStack>
  );
}
FriendList.Item = FriendListItem;

interface FriendListEditableItemProps {
  friend: FriendUser;
  isFirst: boolean;
  isLast: boolean;
  onMove: (followId: string, offset: MoveOffset) => MovedPosition | null;
  onDelete: (target: FriendRemovalTarget) => void;
}

/** 편집 중인 줄. 어디를 길게 눌러도 끌리고, 하루를 열거나 콕하지 않는다 */
function FriendListEditableItem({
  friend,
  isFirst,
  isLast,
  onMove,
  onDelete,
}: FriendListEditableItemProps) {
  const formatUserName = useFormatUserName();
  const { t } = useTranslation(['friend', 'common']);
  const fontScaledSize = useFontScaledSize();
  const drag = useReorderableDrag();
  const isHeld = useIsActive();
  const moveActions = useMoveItemActions({ id: friend.followId, isFirst, isLast, onMove });
  const displayName = formatUserName(friend.name, 'friend');
  const iconSize = fontScaledSize(HANDLE_ICON_SIZE);

  return (
    <LiftedRow>
      {/* 안의 버튼을 스크린리더에서 가리지 않게 묶지 않는다 */}
      <PressableFeedback
        onLongPress={drag}
        delayLongPress={DRAG_PRESS_DELAY_MS}
        isDisabled={isHeld}
        accessible={false}
        className="flex-row items-center pr-1"
      >
        <Box className="flex-1">
          <UserList.Item
            displayName={displayName}
            profileImage={friend.profileImage}
            className="pr-1"
          />
        </Box>
        <Animated.View
          entering={FadeIn.duration(ANIMATION.durationMs.normal)}
          className="flex-row items-center gap-1"
        >
          <Button
            testID="friend-delete"
            variant="tertiary"
            size="sm"
            onPress={() => onDelete({ userId: friend.id, displayName })}
          >
            <Text size="b3" weight="bold" color="danger">
              {t('common:actions.delete')}
            </Text>
          </Button>
          <Box
            className="size-11 items-center justify-center"
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={t('friend:list.moveLabel', { name: displayName })}
            {...getAccessibilityActionProps(moveActions)}
          >
            <MenuIcon width={iconSize} height={iconSize} colorClassName="text-muted" />
          </Box>
        </Animated.View>
      </PressableFeedback>
    </LiftedRow>
  );
}
FriendList.EditableItem = FriendListEditableItem;

interface FriendListLinkProps {
  friend: FriendUser;
  /** 줄 끝 발바닥과 같은 일을 한다 */
  onNudge: () => void;
  children: ReactNode;
}

/** 피드는 다른 탭이라 미리보기는 붙이지 않는다(state-and-routing Link 규칙) */
function FriendListLink({ friend, onNudge, children }: FriendListLinkProps) {
  const formatUserName = useFormatUserName();
  const { t } = useTranslation(['friend', 'todo', 'moderation']);
  const router = useRouter();
  // Link가 navigate로 열어 같은 화면은 한 번만 쌓인다. 메뉴도 같은 동사여야 겹쳐 쌓이지 않는다
  const navigate = useNavigationTap(router.navigate);
  const push = useNavigationTap(router.push);
  const href = { pathname: '/feed', params: { friendId: friend.id } } as const;
  const displayName = formatUserName(friend.name, 'friend');
  const person = { userId: friend.id, name: displayName };

  return (
    <Link href={href} asChild>
      <Link.Trigger>
        <PressableFeedback
          // 이름이 같은 친구를 태그로 가린다
          accessibilityLabel={t('friend:list.friendLabel', {
            name: displayName,
            userTag: friend.userTag,
          })}
        >
          {children}
        </PressableFeedback>
      </Link.Trigger>
      <Link.Menu>
        <Link.MenuAction icon="person.2" onPress={() => navigate(href)}>
          {t('friend:list.openFeed')}
        </Link.MenuAction>
        <Link.MenuAction icon="hand.point.up.left" onPress={onNudge}>
          {t('todo:friendTodo.nudge')}
        </Link.MenuAction>
        <Link.MenuAction
          icon="flag"
          onPress={() =>
            push({
              pathname: '/users/[userId]/report',
              params: {
                ...person,
                targetType: createProfileReportTarget({ userId: friend.id }).targetType,
              },
            })
          }
        >
          {t('moderation:menu.report')}
        </Link.MenuAction>
        <Link.MenuAction
          icon="nosign"
          destructive
          onPress={() => push({ pathname: '/users/[userId]/block', params: person })}
        >
          {t('moderation:block.action')}
        </Link.MenuAction>
      </Link.Menu>
    </Link>
  );
}
FriendList.Link = FriendListLink;

/** 자리가 남았으면 초대 한 줄, 다 찼으면 자리를 늘리는 길이다 */
function FriendListFooter() {
  const { t } = useTranslation('invite');
  const fontScaledSize = useFontScaledSize();
  const { isReached } = useFriendLimit();
  const plusIconSize = fontScaledSize(PLUS_ICON_SIZE);
  const openInvite = useInviteEntry('friends_list');

  if (isReached) {
    return <FriendLimitNotice inviteEntry="friends_list" />;
  }
  if (openInvite == null) {
    return null;
  }

  return (
    <ListRow
      onPress={openInvite}
      className="min-h-15 px-4.5"
      left={
        <Box className="size-11 items-center justify-center rounded-full bg-accent-soft">
          <PlusIcon
            width={plusIconSize}
            height={plusIconSize}
            colorClassName="text-foreground"
            faceColorClassName="text-transparent"
          />
        </Box>
      }
      contents={
        <ListRow.Texts
          type="1RowTypeA"
          top={t('entry.inviteFriends')}
          topProps={{ weight: 'semibold', color: 'accent' }}
        />
      }
    />
  );
}
FriendList.Footer = FriendListFooter;

function FriendListLoading() {
  return (
    <UserList.Loading
      ListHeaderComponent={
        <HStack align="center" justify="between" className="min-h-11 pr-4 pl-4.5">
          <TextSkeleton size="b4" className="w-10" />
          <TextSkeleton size="b3" className="w-8" />
        </HStack>
      }
      actions={<Skeleton className="mr-11 h-9 w-16 rounded-full" />}
    />
  );
}
FriendList.Loading = FriendListLoading;

function FriendListError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback reset={reset} offsetTop={PILL_TABS_HEIGHT} />;
}
FriendList.Error = FriendListError;

/** 초대를 쓸 수 있으면 링크로 데려오는 길을, 없으면 태그로 찾는 길만 보인다 */
function FriendListEmpty() {
  const { t } = useTranslation(['friend', 'invite']);
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const openInvite = useInviteEntry('friends_empty');

  if (openInvite == null) {
    return (
      <Result
        icon={<FriendIllustration />}
        offsetTop={PILL_TABS_HEIGHT}
        title={t('list.emptyTitle')}
        description={t('list.emptyDescription')}
        button={
          <Result.Button onPress={() => push('/friends/add')}>
            {t('invite:entry.findByTag')}
          </Result.Button>
        }
      />
    );
  }

  return (
    <Result
      icon={<FriendIllustration />}
      offsetTop={PILL_TABS_HEIGHT}
      title={t('invite:entry.friendsEmptyTitle')}
      description={t('invite:entry.friendsEmptyDescription', {
        days: InviteRewardPolicy.getPremiumDays(INVITEE_REWARDS),
      })}
      button={
        <VStack align="center" gap={12}>
          <Result.Button testID="friends-empty-invite" onPress={openInvite}>
            {t('invite:entry.inviteFriends')}
          </Result.Button>
          <TextButton className="self-center" onPress={() => push('/friends/add')}>
            {t('invite:entry.findByTag')}
          </TextButton>
        </VStack>
      }
    />
  );
}
FriendList.Empty = FriendListEmpty;

interface FriendMenuTarget {
  id: string;
  displayName: string;
  profileImage: string | null;
}

/** 친구 한 사람에게 할 수 있는 일을 시트로 연다. 고르면 시트를 내리고 그 화면으로 간다 */
function useOpenFriendMenu() {
  const openSheet = useOpenSheet();
  const router = useRouter();

  return async ({ id, displayName, profileImage }: FriendMenuTarget) => {
    const choice = await openSheet<ModerationAction>((close) => (
      <FriendMenu displayName={displayName} profileImage={profileImage} onChange={close} />
    ));

    if (choice === 'report') {
      const { targetType } = createProfileReportTarget({ userId: id });
      router.push({
        pathname: '/users/[userId]/report',
        params: { userId: id, name: displayName, targetType },
      });
    }
    if (choice === 'block') {
      router.push({
        pathname: '/users/[userId]/block',
        params: { userId: id, name: displayName },
      });
    }
  };
}

interface FriendMenuProps extends Omit<FriendMenuTarget, 'id'> {
  onChange: (action: ModerationAction) => void;
}

function FriendMenu({ displayName, profileImage, onChange }: FriendMenuProps) {
  return (
    <VStack gap={12}>
      <HStack align="center" gap={12}>
        <UserAvatar alt={displayName} className="size-11" profileImage={profileImage} />
        <Text size="b1" weight="bold" numberOfLines={1} className="flex-1">
          {displayName}
        </Text>
      </HStack>
      <ModerationMenu className="-mx-4" onChange={onChange} />
    </VStack>
  );
}
