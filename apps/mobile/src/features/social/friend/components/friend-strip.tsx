import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useHaptics } from '@src/bootstrap/providers/di-context';
import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import {
  selectProfileImage,
  useGetMeQueryOptions,
} from '@src/features/identity/user/queries/user.queries';
import { useFeedFriendId } from '@src/features/planning/todo/hooks/use-feed-params';
import { useInviteEntry } from '@src/features/social/invite/hooks/use-invite-entry';
import { useGetInviteAvailabilityQueryOptions } from '@src/features/social/invite/queries/invite.queries';
import { useTrack } from '@src/shared/analytics';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  Box,
  type DuotoneIcon,
  FriendsIcon,
  getTextMetrics,
  HStack,
  PlusIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  RefreshIcon,
  Text,
  TextSkeleton,
  useAdaptivePaneLayoutKey,
  useFetchNextPage,
  VStack,
  BottomSheet,
  TextButton,
  useOpenSheet,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import {
  useInfiniteQuery,
  usePrefetchInfiniteQuery,
  usePrefetchQuery,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { PressableFeedback, Separator, Skeleton } from 'heroui-native';
import {
  memo,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
  useEffectEvent,
} from 'react';
import { I18nManager } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { FriendUser } from '../domains/friend.model';
import {
  useGetFriendsInfiniteQueryOptions,
  useGetReceivedRequestsInfiniteQueryOptions,
} from '../queries/friend.queries';
import { findFriendStripRevealOffset } from '../utils/friend-strip-scroll.geometry';
import { ReceivedRequestList } from './received-request-list';

/** 얼굴 40 + 양쪽 선택 테두리 2.5 + 테두리 안쪽 여백 1.5. 선택 여부와 관계없이 늘 같은 크기다 */
const AVATAR_FRAME_SIZE = 48;
const LABEL_GAP = 4;
const MIN_ITEM_WIDTH = 60;
/** 이름 칸은 글자 배율이 커져도 한글 네 글자 정도가 보이게 넓힌다 */
const LABEL_WIDTH_IN_EM = 4.5;
const DIVIDER_HEIGHT = 32;
/** 칸이 얼굴보다 넓어 첫 얼굴은 화면 끝에서 16에 놓인다 */
const STRIP_PADDING = 6;
const ACTION_ICON_SIZE = 24;
const LOADING_ITEM_COUNT = 8;
/** 가로 목록이라 1은 목록 폭 한 번. 끝에서 두 화면 앞에서 다음 페이지를 미리 부른다 */
const END_REACHED_THRESHOLD = 2;
/** 빠르게 넘길 때 새 칸을 그 프레임에 그리지 않도록 앞뒤 600pt(친구 8명쯤)를 미리 그려 둔다 */
const DRAW_DISTANCE = 600;

interface FriendStripProps {
  /** 친구가 없을 때 "나" 옆에 두는 칸. 안내 말풍선을 언제 띄울지는 화면이 알아 `FriendStrip.Empty`를 조립해 넘긴다 */
  empty: ReactNode;
}

/** 친구는 서버 순서(친구 목록 편집에서 정한 순서)대로 커서 페이지를 이어 붙인다 */
export function FriendStrip({ empty }: FriendStripProps) {
  const { t } = useTranslation('friend');
  const formatUserName = useFormatUserName();
  const listRef = useRef<FlashListRef<FriendUser>>(null);
  const [isListLoaded, setIsListLoaded] = useState(false);
  const { width, height } = useFriendStripItemSize();
  const edgeInsets = useStripEdgeInsets();
  const friendsQueryOptions = useGetFriendsInfiniteQueryOptions();
  // 아래에서 내 정보를 기다리며 멈추기 전에 친구 목록도 함께 받기 시작한다
  usePrefetchInfiniteQuery(friendsQueryOptions);
  // 빈 안내가 초대를 권할지 친구와 함께 받아 두어, 뜬 뒤에 모양이 바뀌지 않게 한다
  usePrefetchQuery(useGetInviteAvailabilityQueryOptions());
  const { data: profileImage } = useSuspenseQuery({
    ...useGetMeQueryOptions(),
    select: selectProfileImage,
  });
  const [selectedFriendId, selectFriend] = useFeedFriendId();
  const {
    data: friendPages,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery(friendsQueryOptions);

  const { items: friends } = friendPages;

  const { fetchOnEndReached, retry } = useFetchNextPage({
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  });

  return (
    <HStack align="start" style={{ height }}>
      <Box style={{ paddingLeft: STRIP_PADDING + edgeInsets.start }}>
        <FriendStrip.Item
          name={t('friendStrip.me')}
          profileImage={profileImage}
          width={width}
          isSelected={selectedFriendId == null}
          onPress={selectFriend}
        />
      </Box>
      <Divider />
      {friends.length === 0 ? (
        <>
          <ReceivedRequestsCell />
          {empty}
        </>
      ) : (
        <>
          <FlashList
            ref={listRef}
            horizontal
            data={friends}
            extraData={selectedFriendId}
            keyExtractor={(friend) => friend.followId}
            renderItem={({ item: friend }) => (
              <FriendStrip.Item
                friendId={friend.id}
                name={formatUserName(friend.name, 'friend')}
                profileImage={friend.profileImage}
                width={width}
                isSelected={selectedFriendId === friend.id}
                onPress={selectFriend}
              />
            )}
            ListHeaderComponent={<ReceivedRequestsCell />}
            ListFooterComponent={
              <ListEnd
                hasNextPage={hasNextPage}
                isFetchNextPageError={isFetchNextPageError}
                onRetry={retry}
              />
            }
            onEndReached={fetchOnEndReached}
            onEndReachedThreshold={END_REACHED_THRESHOLD}
            drawDistance={DRAW_DISTANCE}
            // 위치 유지가 먼저 그려진 끝 칸을 붙잡으면 친구가 들어오며 줄이 끝까지 밀린다
            maintainVisibleContentPosition={{ disabled: true }}
            onLoad={() => setIsListLoaded(true)}
            showsHorizontalScrollIndicator={false}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingRight: STRIP_PADDING + edgeInsets.end }}
          />
          <SelectedFriendReveal
            listRef={listRef}
            friends={friends}
            selectedFriendId={selectedFriendId}
            isListLoaded={isListLoaded}
          />
        </>
      )}
    </HStack>
  );
}

interface FriendStripItemProps {
  /** 없으면 "나"다 */
  friendId?: string;
  name: string;
  profileImage: string | null;
  /** 칸 폭. 셀마다 글꼴 배율을 다시 읽지 않게 친구 줄이 한 번 정해 넘긴다 */
  width: number;
  /** 피드 route의 선택을 친구 줄이 한 번 읽어 넘긴다. 칸마다 route 훅을 부르지 않는다 */
  isSelected: boolean;
  onPress: (friendId: string | undefined) => void;
}

/** 원시 값만 받아 페이지가 붙거나 부모가 다시 그려져도 같은 친구 칸은 다시 그리지 않는다 */
FriendStrip.Item = memo(function Item({
  friendId,
  name,
  profileImage,
  width,
  isSelected,
  onPress,
}: FriendStripItemProps) {
  const haptics = useHaptics();
  const { t } = useTranslation('friend');
  const pressOnce = useSingleTap((pressedFriendId: string | undefined) => {
    haptics.selection();
    onPress(pressedFriendId);
  });

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={
        friendId == null ? t('friendStrip.meLabel') : t('friendStrip.friendLabel', { name })
      }
      accessibilityState={{ selected: isSelected }}
      testID={friendId == null ? 'friend-strip-me' : `friend-strip-item-${friendId}`}
      onPress={() => {
        if (isSelected) {
          return;
        }
        pressOnce(friendId);
      }}
    >
      <StripCell
        width={width}
        avatar={
          <AvatarRing isSelected={isSelected}>
            <UserAvatar className="size-10" alt={name} profileImage={profileImage} />
          </AvatarRing>
        }
        label={
          <Text
            size="e1"
            color={isSelected ? 'default' : 'muted'}
            weight={isSelected ? 'bold' : 'medium'}
            align="center"
            numberOfLines={1}
            className="w-full px-0.5"
          >
            {name}
          </Text>
        }
      />
    </PressableFeedback>
  );
});

function FriendStripLoading() {
  const { height } = useFriendStripItemSize();
  const edgeInsets = useStripEdgeInsets();

  return (
    <HStack align="start" className="overflow-hidden" style={{ height }}>
      <Box style={{ paddingLeft: STRIP_PADDING + edgeInsets.start }}>
        <SkeletonCell />
      </Box>
      <Divider />
      <HStack>
        {range(LOADING_ITEM_COUNT).map((index) => (
          <SkeletonCell key={index} />
        ))}
      </HStack>
    </HStack>
  );
}
FriendStrip.Loading = FriendStripLoading;

function FriendStripError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['friend', 'common']);
  const { height } = useFriendStripItemSize();
  const edgeInsets = useStripEdgeInsets();

  return (
    <QueryErrorFallback.Inline
      message={t('friend:list.loadFailed')}
      reset={reset}
      className="px-4"
      style={{ height, marginLeft: edgeInsets.start, marginRight: edgeInsets.end }}
    />
  );
}
FriendStrip.Error = FriendStripError;

interface FriendStripEmptyProps {
  /** 사용자가 피드를 내리는 등 다른 일을 시작해 안내를 닫아야 할 때 */
  isHintDismissed?: boolean;
  /** 먼저 뜰 자동 화면(알림 화면·새로운 기능)이 남았으면 false라 안내를 미룬다 */
  shouldShowHint?: boolean;
}

/** 초대를 쓸 수 있으면 초대로, 없으면 친구 찾기로 보낸다. 말풍선은 첫 탭이 칸에 닿도록 통과시키고, 닫으면 계정마다 저장돼 다시 보이지 않는다 */
function FriendStripEmpty({ isHintDismissed, shouldShowHint = true }: FriendStripEmptyProps) {
  const { t } = useTranslation('friend');
  const { trackEvent } = useTrack();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const openInvite = useInviteEntry('friend_strip_empty');
  const isInviteAvailable = openInvite != null;
  const layoutKey = useAdaptivePaneLayoutKey();
  const label = isInviteAvailable ? t('friendStrip.emptyInvite') : t('friendStrip.findFriends');
  const hint = isInviteAvailable
    ? t('friendStrip.emptyInviteHint')
    : t('friendStrip.emptySearchHint');

  return (
    <CoachmarkPopover
      kind="friend-strip"
      Icon={FriendsIcon}
      description={hint}
      dismissKey={layoutKey}
      isDismissed={isHintDismissed}
      shouldAutoOpen={shouldShowHint}
      placement="bottom"
      align="start"
      avoidCollisions
      isPassThrough
      onDismiss={() =>
        trackEvent('friend_strip_hint_dismissed', {
          hint: isInviteAvailable ? 'invite' : 'search',
        })
      }
    >
      <PressableFeedback
        testID="friend-strip-empty"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={hint}
        onPress={() => {
          if (openInvite != null) {
            openInvite();
            return;
          }
          push('/friends/search');
        }}
      >
        <ActionCell Icon={PlusIcon} label={label} />
      </PressableFeedback>
    </CoachmarkPopover>
  );
}
FriendStrip.Empty = FriendStripEmpty;

function ListEnd({
  hasNextPage,
  isFetchNextPageError,
  onRetry,
}: {
  hasNextPage: boolean;
  isFetchNextPageError: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation(['friend', 'common']);
  const router = useRouter();
  const push = useNavigationTap(router.push);

  if (isFetchNextPageError) {
    return (
      <PressableFeedback
        accessibilityRole="button"
        accessibilityLabel={t('friendStrip.loadMoreFailedLabel')}
        onPress={onRetry}
      >
        <ActionCell Icon={RefreshIcon} label={t('common:actions.retry')} />
      </PressableFeedback>
    );
  }

  if (hasNextPage) {
    return <SkeletonCell />;
  }

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={t('friendStrip.findFriendsLabel')}
      onPress={() => push('/friends/search')}
    >
      <ActionCell Icon={PlusIcon} label={t('friendStrip.findFriends')} />
    </PressableFeedback>
  );
}

/** 답을 기다리는 친구 요청. 목록을 옮기지 않고 여기서 바로 답한다. 받기 전이거나 없으면 자리도 없다 */
function ReceivedRequestsCell() {
  const { t } = useTranslation('friend');
  const { width } = useFriendStripItemSize();
  const { data: requests } = useInfiniteQuery(useGetReceivedRequestsInfiniteQueryOptions());
  const openFriendRequests = useNavigationTap(useOpenFriendRequests());
  const firstRequest = requests?.items[0];

  if (requests == null || firstRequest == null) {
    return null;
  }

  return (
    <PressableFeedback
      testID="friend-strip-requests"
      accessibilityRole="button"
      accessibilityLabel={t('friendStrip.requestsLabel', { count: requests.totalCount })}
      onPress={openFriendRequests}
    >
      <StripCell
        width={width}
        avatar={
          <AvatarRing>
            <UserAvatar
              className="size-10"
              alt={firstRequest.name ?? firstRequest.userTag}
              profileImage={firstRequest.profileImage}
            />
          </AvatarRing>
        }
        label={
          <Text
            size="e1"
            weight="bold"
            color="accent"
            align="center"
            numberOfLines={1}
            className="w-full px-0.5 tabular-nums"
          >
            {t('friendStrip.requests', { count: requests.totalCount })}
          </Text>
        }
      />
    </PressableFeedback>
  );
}

/** 딥링크로 아직 안 불러온 친구를 고르면 친구 피드가 페이지를 이어 불러오고, 같은 캐시라 나타나는 순간 옮긴다 */
function SelectedFriendReveal({
  listRef,
  friends,
  selectedFriendId,
  isListLoaded,
}: {
  listRef: RefObject<FlashListRef<FriendUser> | null>;
  friends: readonly FriendUser[];
  selectedFriendId: string | undefined;
  isListLoaded: boolean;
}) {
  const { width } = useFriendStripItemSize();
  const { end: endInset } = useStripEdgeInsets();
  const hasRevealedRef = useRef(false);
  const selectedIndex = friends.findIndex((friend) => friend.id === selectedFriendId);

  useEffect(() => {
    const list = listRef.current;
    if (!isListLoaded || list == null || selectedIndex < 0) {
      return;
    }
    const layout = list.getLayout(selectedIndex);
    if (layout == null) {
      return;
    }
    const offset = findFriendStripRevealOffset({
      itemStart: list.getFirstItemOffset() + layout.x,
      itemWidth: layout.width,
      scrollOffset: list.getAbsoluteLastScrollOffset(),
      // 끝 레일 밑에 든 칸은 보이지 않는 것으로 친다
      viewportWidth: list.getWindowSize().width - endInset,
      edgePeek: Math.round(width / 2),
    });
    if (offset != null) {
      // 화면에 처음 들어올 때는 바로 그 자리에서 시작하고, 이후 선택은 부드럽게 옮긴다
      list.scrollToOffset({ offset, animated: hasRevealedRef.current });
    }
    hasRevealedRef.current = true;
  }, [isListLoaded, listRef, selectedIndex, width, endInset]);

  return null;
}

/** 칸 크기는 앱 글자 크기 설정에서만 정해져 데이터·선택과 무관하다. 목록·스켈레톤·오류가 같은 높이를 쓴다 */
function useFriendStripItemSize() {
  const { fontScale } = useFontScale();
  const { fontSize, lineHeight } = getTextMetrics('e1', fontScale);

  return {
    width: Math.max(MIN_ITEM_WIDTH, Math.round(fontSize * LABEL_WIDTH_IN_EM)),
    height: AVATAR_FRAME_SIZE + LABEL_GAP + lineHeight,
  };
}

function StripCell({
  width,
  avatar,
  label,
}: {
  width: number;
  avatar: ReactNode;
  label: ReactNode;
}) {
  return (
    <VStack align="center" gap={LABEL_GAP} style={{ width }}>
      {avatar}
      {label}
    </VStack>
  );
}

function AvatarRing({
  isSelected = false,
  children,
}: {
  isSelected?: boolean;
  children: ReactNode;
}) {
  return (
    <Box
      className={cn(
        'items-center justify-center rounded-full border-[2.5px]',
        isSelected ? 'border-accent' : 'border-transparent',
      )}
      style={{ width: AVATAR_FRAME_SIZE, height: AVATAR_FRAME_SIZE }}
    >
      {children}
    </Box>
  );
}

function ActionCell({ Icon, label }: { Icon: DuotoneIcon; label: string }) {
  const fontScaledSize = useFontScaledSize();
  const { width } = useFriendStripItemSize();
  const iconSize = fontScaledSize(ACTION_ICON_SIZE);

  return (
    <StripCell
      width={width}
      avatar={
        <AvatarRing>
          <Box className="size-10 items-center justify-center rounded-full bg-accent-soft">
            <Icon
              width={iconSize}
              height={iconSize}
              colorClassName="text-foreground"
              faceColorClassName="text-transparent"
            />
          </Box>
        </AvatarRing>
      }
      label={
        <Text
          size="e1"
          weight="medium"
          color="muted"
          align="center"
          numberOfLines={1}
          className="w-full px-0.5"
        >
          {label}
        </Text>
      }
    />
  );
}

function SkeletonCell() {
  const { width } = useFriendStripItemSize();

  return (
    <StripCell
      width={width}
      avatar={
        <AvatarRing>
          <Skeleton className="size-10 rounded-full" />
        </AvatarRing>
      }
      label={<TextSkeleton size="e1" className="w-8" />}
    />
  );
}

function Divider() {
  return (
    <Separator
      orientation="vertical"
      thickness={1}
      className="bg-separator"
      style={{ height: DIVIDER_HEIGHT, marginTop: (AVATAR_FRAME_SIZE - DIVIDER_HEIGHT) / 2 }}
    />
  );
}

/** 줄은 iPhone Duo 세로 레일 밑까지 밀리고 내용만 레일을 피한다. left·right는 RTL에서 바뀌어 inset도 바꿔 읽는다 */
function useStripEdgeInsets() {
  const insets = useSafeAreaInsets();

  return I18nManager.isRTL
    ? { start: insets.right, end: insets.left }
    : { start: insets.left, end: insets.right };
}

/** 받은 친구 요청에 답하는 시트를 연다. 한 쪽에 다 담기지 않으면 친구 화면의 받은 요청으로 간다 */
function useOpenFriendRequests() {
  const openSheet = useOpenSheet();
  const router = useRouter();

  return async () => {
    const choice = await openSheet<'all'>((close) => (
      <FriendRequestBottomSheet onClose={() => close()} onSeeAll={() => close('all')} />
    ));

    if (choice === 'all') {
      router.push({ pathname: '/friends', params: { view: 'receiver' } });
    }
  };
}

interface FriendRequestBottomSheetProps {
  /** 마지막 요청까지 답했을 때 */
  onClose: () => void;
  onSeeAll: () => void;
}

/** 받은 친구 요청에 그 자리에서 답하는 시트 내용 */
function FriendRequestBottomSheet({ onClose, onSeeAll }: FriendRequestBottomSheetProps) {
  const { t } = useTranslation('friend');
  const { data: requests, hasNextPage } = useInfiniteQuery(
    useGetReceivedRequestsInfiniteQueryOptions(),
  );
  const isFinished = requests?.items.length === 0;
  const close = useEffectEvent(onClose);

  useEffect(() => {
    if (isFinished) {
      close();
    }
  }, [isFinished]);

  return (
    <VStack gap={8}>
      <BottomSheet.Title>{t('requestSheet.title')}</BottomSheet.Title>
      <Box>
        {requests?.items.map((request) => (
          <ReceivedRequestList.Item key={request.id} request={request} className="px-0" />
        ))}
      </Box>
      {hasNextPage && (
        <TextButton variant="arrow" className="self-center" onPress={onSeeAll}>
          {t('requestSheet.seeAll')}
        </TextButton>
      )}
    </VStack>
  );
}
