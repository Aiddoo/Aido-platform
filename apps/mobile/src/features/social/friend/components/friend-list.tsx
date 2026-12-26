import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { UserList } from '@src/features/identity/user/components/user-list';
import type { BlockTarget } from '@src/features/social/moderation/domains/user-block.model';
import { createProfileReportTarget } from '@src/features/social/moderation/domains/user-report.model';
import { ANIMATION } from '@src/shared/constants/animation';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useReorderableList } from '@src/shared/hooks/use-reorderable-list';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  BlockIcon,
  Button,
  FlagIcon,
  HintPopoverContent,
  HStack,
  IconButton,
  PILL_TABS_HEIGHT,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  InfiniteListFooter,
  InfoIcon,
  ListRow,
  MenuActionItem,
  MenuIcon,
  MoreIcon,
  Text,
  TextButton,
  TextSkeleton,
  TintedRefreshControl,
  useFetchNextPage,
  useConfirmBottomSheet,
  VStack,
  MenuContent,
  getTouchTargetInset,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation, useQueryClient, useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { Link, useRouter } from 'expo-router';
import { Menu, Popover, PressableFeedback, Skeleton } from 'heroui-native';
import { type ReactNode, useState } from 'react';
import Animated, {
  FadeInLeft,
  FadeInRight,
  FadeOutLeft,
  FadeOutRight,
  LinearTransition,
} from 'react-native-reanimated';
import ReorderableList, { useIsActive, useReorderableDrag } from 'react-native-reorderable-list';
import { match } from 'ts-pattern';

import type { FriendUser } from '../domains/friend.model';
import { useFriendListIsEditing } from '../hooks/use-friend-list-params';
import { refreshFriends } from '../queries/friend-cache';
import {
  useRemoveFriendMutationOptions,
  useReorderFriendMutationOptions,
} from '../queries/friend.mutations';
import { useGetFriendsInfiniteQueryOptions } from '../queries/friend.queries';

/** 편집 안내 ⓘ 칸(size-4) */
const EDIT_HINT_BUTTON_SIZE = 16;

interface FriendListProps {
  /** 초대를 쓸 수 있으면 빈 목록에서 링크로 데려오는 길을 먼저 보인다. 없으면 태그 찾기만 안내한다 */
  onInvite?: () => void;
  /** 초대받은 사람이 받는 프리미엄 일수. 빈 목록 안내 문구에 쓴다 */
  inviteWelcomeDays?: number;
}

interface FriendRemovalTarget {
  userId: string;
  displayName: string;
}

export function FriendList({ onInvite, inviteWelcomeDays }: FriendListProps) {
  const { t } = useTranslation('friend');
  const {
    data: friendList,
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
  const reorderFriend = useMutation(useReorderFriendMutationOptions());
  const confirmRemoveFriend = useConfirmRemoveFriend();
  const [isEditing] = useFriendListIsEditing();
  const queryClient = useQueryClient();
  const [isRefreshing, handleRefresh] = useRefresh(() => refreshFriends(queryClient));

  const { items: friends, totalCount } = friendList;

  const reorderableList = useReorderableList({
    items: friends,
    updatedAt: dataUpdatedAt,
    isPending: reorderFriend.isPending,
    error: reorderFriend.error,
    getItemId: (friend) => friend.followId,
    onReorder: ({ instruction: { movedId, targetId: targetFollowId, position } }) => {
      reorderFriend.mutate({
        followId: movedId,
        input: { targetFollowId, position },
      });
    },
  });

  return (
    <ReorderableList
      {...reorderableList}
      shouldUpdateActiveItem
      keyExtractor={(item) => item.followId}
      ListHeaderComponent={
        totalCount > 0 ? (
          <HStack className="py-3" align="center" justify="between">
            <Text size="b4" color="muted">
              {t('list.friendCount', { count: totalCount })}
            </Text>
            <EditModeGuideTooltip />
          </HStack>
        ) : undefined
      }
      extraData={isEditing}
      renderItem={({ item }) => (
        <FriendList.Item friend={item} isEditing={isEditing} onDelete={confirmRemoveFriend} />
      )}
      ListEmptyComponent={
        <FriendList.Empty onInvite={onInvite} inviteWelcomeDays={inviteWelcomeDays} />
      }
      ListFooterComponent={
        <InfiniteListFooter
          isFetchingNextPage={isFetchingNextPage}
          isFetchNextPageError={isFetchNextPageError}
          onRetry={retry}
        />
      }
      onEndReached={fetchOnEndReached}
      onEndReachedThreshold={0.5}
      refreshControl={<TintedRefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />}
      style={{ flex: 1 }}
      contentContainerStyle={{ flexGrow: 1 }}
    />
  );
}

interface FriendListItemProps {
  friend: FriendUser;
  isEditing: boolean;
  onDelete: (target: FriendRemovalTarget) => void;
}

function FriendListItem({ friend, isEditing, onDelete }: FriendListItemProps) {
  const drag = useReorderableDrag();
  const isActive = useIsActive();
  const fontScaledSize = useFontScaledSize();
  const { t } = useTranslation(['common', 'friend']);
  const displayName = friend.name ?? t('friend:fallbackName');

  // 끌기는 바깥 행이, 평소 누름은 안쪽 Link가 받는다. 편집 중이 아니면 바깥은 Link를 스크린리더에서 가리지 않는다
  return (
    <PressableFeedback
      onLongPress={isEditing ? drag : undefined}
      isDisabled={isActive}
      accessible={isEditing}
      className={cn(isActive && 'rounded-xl bg-gray-1')}
    >
      <HStack align="center">
        {isEditing && (
          <Animated.View
            entering={FadeInLeft.duration(ANIMATION.durationMs.normal)}
            exiting={FadeOutLeft.duration(ANIMATION.durationMs.fast)}
            className="justify-center pr-3"
          >
            <MenuIcon
              width={fontScaledSize(18)}
              height={fontScaledSize(18)}
              colorClassName="text-gray-5"
            />
          </Animated.View>
        )}
        <Animated.View
          className="flex-1"
          layout={LinearTransition.duration(ANIMATION.durationMs.normal)}
        >
          <FriendList.Link friendId={friend.id} displayName={displayName} isEditing={isEditing}>
            <ListRow
              left={
                <UserAvatar
                  alt={displayName}
                  className="size-10"
                  profileImage={friend.profileImage}
                />
              }
              contents={<ListRow.Texts type="1RowTypeA" top={displayName} />}
              right={match({ isEditing, isActive })
                .with({ isEditing: false }, () => (
                  <FriendModerationMenu userId={friend.id} displayName={displayName} />
                ))
                .with({ isEditing: true, isActive: false }, () => (
                  <Animated.View
                    entering={FadeInRight.duration(ANIMATION.durationMs.normal)}
                    exiting={FadeOutRight.duration(ANIMATION.durationMs.fast)}
                  >
                    <Button
                      testID="friend-delete"
                      variant="tertiary"
                      size="sm"
                      onPress={() => onDelete({ userId: friend.id, displayName })}
                    >
                      {t('actions.delete')}
                    </Button>
                  </Animated.View>
                ))
                .with({ isEditing: true, isActive: true }, () => null)
                .exhaustive()}
            />
          </FriendList.Link>
        </Animated.View>
      </HStack>
    </PressableFeedback>
  );
}
FriendList.Item = FriendListItem;

interface FriendListLinkProps {
  friendId: string;
  displayName: string;
  isEditing: boolean;
  children: ReactNode;
}

/** 피드는 다른 탭이라 미리보기는 붙이지 않는다(state-and-routing Link 규칙). 편집 중에는 끌기와 겹치는 메뉴를 붙이지 않는다 */
function FriendListLink({ friendId, displayName, isEditing, children }: FriendListLinkProps) {
  const { t } = useTranslation(['friend', 'todo', 'moderation']);
  const router = useRouter();
  // Link가 navigate로 열어 같은 화면은 한 번만 쌓인다. 메뉴도 같은 동사여야 겹쳐 쌓이지 않는다
  const navigate = useSingleTap(router.navigate);
  const push = useSingleTap(router.push);
  const href = { pathname: '/feed', params: { friendId } } as const;

  return (
    <Link href={href} asChild>
      <Link.Trigger>
        <PressableFeedback isDisabled={isEditing}>{children}</PressableFeedback>
      </Link.Trigger>
      {!isEditing && (
        <Link.Menu>
          <Link.MenuAction icon="person.2" onPress={() => navigate(href)}>
            {t('friend:list.openFeed')}
          </Link.MenuAction>
          <Link.MenuAction
            icon="hand.point.up.left"
            onPress={() =>
              push({
                pathname: '/users/[userId]/nudge',
                params: { userId: friendId, name: displayName },
              })
            }
          >
            {t('todo:friendTodo.nudge')}
          </Link.MenuAction>
          <Link.MenuAction
            icon="flag"
            onPress={() => {
              const target = createProfileReportTarget({ userId: friendId });
              push({
                pathname: '/users/[userId]/report',
                params: { userId: friendId, name: displayName, targetType: target.targetType },
              });
            }}
          >
            {t('moderation:menu.report')}
          </Link.MenuAction>
          <Link.MenuAction
            icon="nosign"
            destructive
            onPress={() =>
              push({
                pathname: '/users/[userId]/block',
                params: { userId: friendId, name: displayName },
              })
            }
          >
            {t('moderation:block.action')}
          </Link.MenuAction>
        </Link.Menu>
      )}
    </Link>
  );
}
FriendList.Link = FriendListLink;

function FriendModerationMenu({ userId, displayName }: BlockTarget) {
  const { t } = useTranslation('moderation');
  const fontScaledSize = useFontScaledSize();
  const router = useRouter();
  const push = useSingleTap(router.push);
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Menu isOpen={isOpen} onOpenChange={setIsOpen}>
      <Menu.Trigger asChild>
        <PressableFeedback
          hitSlop={8}
          className="size-11 items-center justify-center rounded-full"
          accessibilityRole="button"
          accessibilityLabel={t('menu.moreFor', { name: displayName })}
          accessibilityState={{ expanded: isOpen }}
        >
          <MoreIcon
            width={fontScaledSize(18)}
            height={fontScaledSize(18)}
            colorClassName="text-gray-6"
          />
        </PressableFeedback>
      </Menu.Trigger>
      <MenuContent width={180}>
        <MenuActionItem
          Icon={FlagIcon}
          title={t('menu.report')}
          onPress={() => {
            const target = createProfileReportTarget({ userId });
            push({
              pathname: '/users/[userId]/report',
              params: { userId, name: displayName, targetType: target.targetType },
            });
          }}
        />
        <MenuActionItem
          Icon={BlockIcon}
          title={t('block.action')}
          variant="danger"
          onPress={() =>
            push({ pathname: '/users/[userId]/block', params: { userId, name: displayName } })
          }
        />
      </MenuContent>
    </Menu>
  );
}

function FriendListLoading() {
  const fontScaledSize = useFontScaledSize();
  const infoIconSize = fontScaledSize(16);
  return (
    <UserList.Loading
      ListHeaderComponent={
        <HStack className="py-3" align="center" justify="between">
          <TextSkeleton size="b4" className="w-16" />
          <Skeleton
            className="rounded-full"
            style={{ width: infoIconSize, height: infoIconSize }}
          />
        </HStack>
      }
    />
  );
}
FriendList.Loading = FriendListLoading;

function FriendListError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback reset={reset} offsetTop={PILL_TABS_HEIGHT} />;
}
FriendList.Error = FriendListError;

function FriendListEmpty({ onInvite, inviteWelcomeDays }: FriendListProps) {
  const { t } = useTranslation(['friend', 'invite']);
  const router = useRouter();
  const push = useSingleTap(router.push);

  if (onInvite != null) {
    return (
      <Result
        offsetTop={PILL_TABS_HEIGHT}
        title={t('invite:entry.friendsEmptyTitle')}
        description={t('invite:entry.friendsEmptyDescription', {
          days: inviteWelcomeDays,
        })}
        button={
          <VStack gap={8}>
            <Button testID="friends-empty-invite" onPress={onInvite}>
              {t('invite:entry.inviteFriends')}
            </Button>
            <TextButton
              size="sm"
              variant="underline"
              className="self-center"
              onPress={() => push('/friends/add')}
            >
              {t('invite:entry.findByTag')}
            </TextButton>
          </VStack>
        }
      />
    );
  }

  return (
    <Result
      offsetTop={PILL_TABS_HEIGHT}
      title={t('list.emptyTitle')}
      button={<Button onPress={() => push('/friends/add')}>{t('invite:entry.findByTag')}</Button>}
    />
  );
}
FriendList.Empty = FriendListEmpty;

function EditModeGuideTooltip() {
  const fontScaledSize = useFontScaledSize();
  const { t } = useTranslation(['friend', 'common']);
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Popover isOpen={isOpen} onOpenChange={setIsOpen}>
      <Popover.Trigger asChild>
        <IconButton
          accessibilityLabel={t('friend:list.editHintLabel')}
          icon={
            <InfoIcon
              width={fontScaledSize(16)}
              height={fontScaledSize(16)}
              colorClassName="text-gray-5"
            />
          }
          className="size-4 min-h-0 min-w-0"
          hitSlop={getTouchTargetInset(EDIT_HINT_BUTTON_SIZE)}
          onPress={() => setIsOpen(true)}
        />
      </Popover.Trigger>
      <HintPopoverContent placement="bottom" description={t('list.editHint')} />
    </Popover>
  );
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
