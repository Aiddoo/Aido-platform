import { NOTIFICATION_CATEGORY } from '@aido/api/vocabulary';
import { useLogger } from '@src/bootstrap/providers/di-context';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { createCheerMessageReportTarget } from '@src/features/social/moderation/domains/user-report.model';
import { useTrack } from '@src/shared/analytics';
import { DEFAULT_PAGE_SIZE } from '@src/shared/constants/page-size';
import { getErrorMessage } from '@src/shared/errors';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useWindowSizeClass } from '@src/shared/hooks/use-window-size-class';
import { useTranslation } from '@src/shared/i18n';
import { useLocalDate } from '@src/shared/providers/local-date-provider';
import {
  BellIcon,
  ChecklistIcon,
  CloudSunIcon,
  CrownIcon,
  FriendsIcon,
  HStack,
  InfiniteList,
  MedalIcon,
  MicIcon,
  NotificationIllustration,
  PILL_TABS_HEIGHT,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  ReminderIcon,
  RepeatIcon,
  ReportIcon,
  Result,
  type StyledIcon,
  Text,
  TextSkeleton,
  TextButton,
} from '@src/shared/ui';
import { getAccessibilityActionProps } from '@src/shared/utils/accessibility-actions';
import {
  useMutation,
  useQueryClient,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { type Href, useRouter } from 'expo-router';
import { type ReactNode, Suspense } from 'react';
import { ScrollView } from 'react-native';
import { match } from 'ts-pattern';

import { NOTIFICATION_LOG_EVENT } from '../constants/notification-log-events';
import type { Notification, NotificationType } from '../domains/notification.model';
import { NotificationPolicy } from '../domains/notification.model';
import { useIsPushReminderOff } from '../hooks/use-is-push-reminder-off';
import {
  useOpenNotificationDestination,
  useResolveNotificationDestination,
} from '../hooks/use-notification-destination';
import { useNotificationCategory } from '../hooks/use-notification-params';
import { refreshNotifications } from '../queries/notification-cache';
import {
  useMarkAllAsReadMutationOptions,
  useMarkAsReadMutationOptions,
} from '../queries/notification.mutations';
import {
  type DateSectionKey,
  useGetNotificationsInfiniteQueryOptions,
  useGetUnreadCountQueryOptions,
} from '../queries/notification.queries';
import {
  findRootStackDetailHref,
  type NotificationDestination,
} from '../utils/notification-destination.view-model';
import { getNotificationLabelKey } from '../utils/notification.view-model';
import { NotificationListRow } from './notification-list-row';

const LOADING_ROW_COUNT = 5;

interface NotificationItemProps {
  notification: Notification;
  /** 길게 눌러 미리보기·메뉴를 열 목적지. 없으면 탭으로만 연다 */
  href: Href | null;
  onOpen: (notification: Notification) => void;
}

export function NotificationList() {
  const [category] = useNotificationCategory();
  const todayKey = useTodayKey();
  const { currentTimezone } = useLocalDate();
  const {
    data: listItems,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery(
    useGetNotificationsInfiniteQueryOptions({
      category,
      limit: DEFAULT_PAGE_SIZE,
      todayDateKey: todayKey,
      timezone: currentTimezone,
    }),
  );
  const queryClient = useQueryClient();
  const [isRefreshing, handleRefresh] = useRefresh(() => refreshNotifications(queryClient));
  const openNotification = useOpenNotification();
  const findNotificationHref = useFindNotificationHref();

  return (
    <InfiniteList
      data={listItems}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      isFetchNextPageError={isFetchNextPageError}
      fetchNextPage={fetchNextPage}
      refreshing={isRefreshing}
      onRefresh={handleRefresh}
      renderItem={({ item, index }) =>
        match(item)
          .with({ type: 'header' }, ({ section }) => (
            <NotificationList.SectionHeader
              section={section}
              // 안 읽은 수와 모두 읽음은 모든 분류를 합친 값이라 전체 탭에만 둔다. 첫 머리에 얹어 사라져도 목록이 움직이지 않는다
              right={
                index === 0 && category === NOTIFICATION_CATEGORY.ALL ? (
                  <QueryErrorBoundary fallback={QueryErrorFallback.Hidden}>
                    <Suspense fallback={null}>
                      <NotificationList.MarkAllAsReadButton />
                    </Suspense>
                  </QueryErrorBoundary>
                ) : null
              }
            />
          ))
          .with({ type: 'item' }, ({ entry }) => (
            <NotificationList.Item
              notification={entry}
              href={findNotificationHref(entry)}
              onOpen={openNotification}
            />
          ))
          .exhaustive()
      }
      getItemType={(item) => item.type}
      keyExtractor={(item) =>
        match(item)
          .with({ type: 'header' }, ({ section }) => `header-${section}`)
          .with({ type: 'item' }, ({ entry }) => String(entry.id))
          .exhaustive()
      }
      ListEmptyComponent={<NotificationList.Empty />}
      // 화면이 아래 safe area를 빼지 않아 iOS가 탭 막대·홈 인디케이터만큼 끝을 띄우고 행은 유리 밑으로 스크롤된다
      contentInsetAdjustmentBehavior="automatic"
      // 빈 안내만 칸을 채운다. 행이 있을 때도 채우면 짧은 목록이 iOS 자동 inset만큼 끌려 올라간 채 머문다
      contentContainerStyle={listItems.length === 0 ? { flexGrow: 1 } : { paddingBottom: 24 }}
    />
  );
}

function NotificationListItem({ notification, href, onOpen }: NotificationItemProps) {
  const { t } = useTranslation(['notification', 'moderation']);
  const reportCheer = useReportCheer(notification);
  const handlePress = useNavigationTap(() => onOpen(notification));

  return (
    <NotificationListRow.Link href={href}>
      <NotificationListRow
        // 탈퇴한 친구는 이름 없는 고양이로 남는다
        left={
          NotificationPolicy.isFromFriend(notification) ? (
            <NotificationListRow.Avatar
              alt={notification.title}
              profileImage={notification.sender?.profileImage ?? null}
            />
          ) : (
            <NotificationListRow.Icon Icon={KIND_ICONS[notification.type]} />
          )
        }
        kindLabel={t(`categories.${getNotificationLabelKey(notification.type)}`)}
        title={notification.title}
        body={notification.body}
        createdAt={notification.createdAt}
        isUnread={NotificationPolicy.isUnread(notification)}
        testID={`notification-item-${notification.type}`}
        onPress={handlePress}
        // 받은 응원은 길게 눌러(스크린리더는 동작 메뉴로) 신고한다. 응원은 피드 탭으로 가 미리보기가 탭에
        // params를 남기고 Android에는 Link.Menu가 없어, 상세 route 없는 댓글 행처럼 Link.Menu 대신 길게 누르기다
        onLongPress={reportCheer}
        {...getAccessibilityActionProps(
          reportCheer == null
            ? []
            : [{ name: 'report', label: t('moderation:menu.reportCheer'), onAction: reportCheer }],
        )}
      />
    </NotificationListRow.Link>
  );
}
NotificationList.Item = NotificationListItem;

interface NotificationListSectionHeaderProps {
  section: DateSectionKey;
  right?: ReactNode;
}

function NotificationListSectionHeader({ section, right }: NotificationListSectionHeaderProps) {
  const { t } = useTranslation('common');
  const labelKeys = {
    today: 'relativeDay.today',
    yesterday: 'relativeDay.yesterday',
    thisWeek: 'dateSections.thisWeek',
    thisMonth: 'dateSections.thisMonth',
    earlier: 'dateSections.earlier',
  } as const satisfies Record<DateSectionKey, string>;

  return (
    <HStack align="center" justify="between" gap={12} className="min-h-11 px-4">
      <Text size="b4" color="muted" weight="bold" accessibilityRole="header">
        {t(labelKeys[section])}
      </Text>
      {right}
    </HStack>
  );
}
NotificationList.SectionHeader = NotificationListSectionHeader;

/** 받은 뒤와 같은 자리에 날짜 머리 한 줄과 행을 그린다. 머리·행 여백은 SectionHeader·행과 같다 */
function NotificationListLoading() {
  return (
    <ScrollView className="flex-1">
      <HStack align="center" className="min-h-11 px-4">
        <TextSkeleton size="b4" className="w-12" />
      </HStack>
      {range(LOADING_ROW_COUNT).map((index) => (
        <NotificationListRow.Loading key={index} />
      ))}
    </ScrollView>
  );
}
NotificationList.Loading = NotificationListLoading;

function NotificationListError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['notification', 'common']);

  return (
    <QueryErrorFallback
      offsetTop={PILL_TABS_HEIGHT}
      title={t('notification:list.loadError')}
      reset={reset}
    />
  );
}
NotificationList.Error = NotificationListError;

/** 비어 있는 까닭마다 채우는 길이 다르다. 알림이 꺼져 있으면 켜는 것이 먼저다 */
function NotificationListEmpty() {
  const { t } = useTranslation('notification');
  const [category] = useNotificationCategory();
  const isPushOff = useIsPushReminderOff();
  const router = useRouter();
  const navigate = useNavigationTap(router.navigate);
  const { label, href } = match({ isPushOff, category })
    .returnType<{ label: string; href: Href }>()
    .with({ isPushOff: true }, () => ({
      label: t('permission.turnOn'),
      href: '/settings/notifications',
    }))
    .with({ category: NOTIFICATION_CATEGORY.SOCIAL }, () => ({
      label: t('list.findFriends'),
      href: '/friends/add',
    }))
    .otherwise(() => ({ label: t('list.goToTodos'), href: '/feed' }));

  return (
    <Result
      icon={<NotificationIllustration />}
      offsetTop={PILL_TABS_HEIGHT}
      title={t('list.empty')}
      button={<Result.Button onPress={() => navigate(href)}>{label}</Result.Button>}
    />
  );
}
NotificationList.Empty = NotificationListEmpty;

/** 알림 종류의 그림. 서버가 종류를 더하면 여기서 정해야 빌드가 된다 */
const KIND_ICONS = {
  WEATHER_MORNING: CloudSunIcon,
  WEATHER_EVENING: CloudSunIcon,
  WEEKLY_REPORT: ReportIcon,
  MONTHLY_REPORT: ReportIcon,
  AI_SUGGESTION: RepeatIcon,
  DAILY_COMPLETE: MedalIcon,
  FRIEND_COMPLETED: MedalIcon,
  WEEKLY_ACHIEVEMENT: MedalIcon,
  PREMIUM_GRANT_ENDING: CrownIcon,
  TODO_REMINDER: ChecklistIcon,
  TODO_SHARED: ChecklistIcon,
  WINBACK: ChecklistIcon,
  MORNING_REMINDER: ReminderIcon,
  EVENING_REMINDER: ReminderIcon,
  LUNCH_NUDGE: ReminderIcon,
  STREAK_AT_RISK: ReminderIcon,
  SYSTEM_NOTICE: BellIcon,
  ADMIN_BROADCAST: BellIcon,
  ADMIN_TARGETED: BellIcon,
  FOLLOW_NEW: FriendsIcon,
  FOLLOW_ACCEPTED: FriendsIcon,
  INVITE_JOINED: FriendsIcon,
  INVITE_REWARDED: FriendsIcon,
  INVITE_PROGRESS: FriendsIcon,
  INVITE_QUALIFY_REMINDER: FriendsIcon,
  NUDGE_RECEIVED: FriendsIcon,
  NUDGE_REPLIED: FriendsIcon,
  NUDGE_THANKED: FriendsIcon,
  NUDGE_SUGGEST: FriendsIcon,
  CHEER_RECEIVED: FriendsIcon,
  SOCIAL_DIGEST: FriendsIcon,
  VOICE_NOTE_DIGEST_READY: MicIcon,
} as const satisfies Record<NotificationType, StyledIcon>;

// 여는 곳이 창 크기로 갈린다. 창 크기는 네이티브 구독이라 행마다 읽지 않고 목록이 한 번 불러 넘긴다
function useOpenNotification() {
  const resolveInboxDestination = useResolveInboxDestination();
  const router = useRouter();
  const openDestination = useOpenNotificationDestination({ openRoute: router.navigate });
  const logger = useLogger();
  const { mutate: markAsRead } = useMutation(useMarkAsReadMutationOptions());
  const { trackEvent } = useTrack();
  const reportGate = useEntitlementGate('AI_REPORT', { surface: 'notification_center' });
  const suggestionGate = useEntitlementGate('AI_SUGGESTION', { surface: 'notification_center' });

  return (notification: Notification) => {
    if (NotificationPolicy.isUnread(notification)) {
      markAsRead(notification.id);
    }

    const isBlocked = match(NotificationPolicy.findAiFeature(notification))
      .with('AI_REPORT', () => reportGate.promptIfBlocked())
      .with('AI_SUGGESTION', () => suggestionGate.promptIfBlocked())
      .with(null, () => false)
      .exhaustive();
    if (isBlocked) {
      return;
    }

    const destination = resolveInboxDestination(notification);
    trackEvent('notification_center_opened', {
      type: notification.type,
      destination: destination.kind,
    });
    openDestination(destination).catch((error) =>
      logger.warn(NOTIFICATION_LOG_EVENT.CENTER_NAVIGATION_FAILED, {
        error: getErrorMessage(error),
      }),
    );
  };
}

/** 좁은 화면에서 읽은 알림이 같은 루트 Stack의 상세로 갈 때만 길게 눌러 미리본다. 미리보기 이동은 행 onPress를 거치지 않아 읽음과 AI 프리미엄 안내를 건너뛴다 */
function useFindNotificationHref() {
  const windowSizeClass = useWindowSizeClass();
  const resolveInboxDestination = useResolveInboxDestination();

  return (notification: Notification): Href | null => {
    const isTapOnly =
      windowSizeClass !== 'compact' ||
      NotificationPolicy.isUnread(notification) ||
      NotificationPolicy.findAiFeature(notification) != null;
    if (isTapOnly) {
      return null;
    }
    return findRootStackDetailHref(resolveInboxDestination(notification));
  };
}

// 목록은 알림함 화면에만 있어, 알림함을 여는 알림은 같은 화면을 다시 열지 않고 머문다
function useResolveInboxDestination() {
  const resolveDestination = useResolveNotificationDestination();

  return (notification: Notification): NotificationDestination =>
    notification.target.kind === 'NOTIFICATIONS'
      ? { kind: 'none' }
      : resolveDestination(notification.target);
}

/** 받은 응원이면 그 메시지를 신고하는 화면을 연다. 응원이 아니면 행에 길게 누르기를 달지 않는다 */
function useReportCheer({ receivedCheer, body }: Notification) {
  const formatUserName = useFormatUserName();
  const router = useRouter();
  const push = useNavigationTap(router.push);

  if (receivedCheer == null) {
    return undefined;
  }

  return () => {
    const target = createCheerMessageReportTarget(receivedCheer);
    push({
      pathname: '/users/[userId]/report',
      params: {
        userId: target.targetUserId,
        name: formatUserName(receivedCheer.senderName, 'friend'),
        targetType: target.targetType,
        targetId: target.targetId,
        content: body,
      },
    });
  };
}

/** 안 읽은 수와 모두 읽음. 벨과 같은 수를 읽고, 0이면 없다 */
function NotificationListMarkAllAsReadButton() {
  const { t } = useTranslation('notification');
  const { data: unreadCount } = useSuspenseQuery(useGetUnreadCountQueryOptions());
  const markAllAsRead = useMutation(useMarkAllAsReadMutationOptions());

  if (unreadCount <= 0) {
    return null;
  }

  return (
    <HStack align="center" gap={10}>
      <Text
        size="b4"
        color="muted"
        accessibilityLabel={t('list.unreadCountLabel', { count: unreadCount })}
      >
        {t('list.unreadCount', { count: unreadCount })}
      </Text>
      <TextButton
        size="sm"
        onPress={() => markAllAsRead.mutate()}
        isDisabled={markAllAsRead.isPending}
      >
        {t('list.markAllRead')}
      </TextButton>
    </HStack>
  );
}
NotificationList.MarkAllAsReadButton = NotificationListMarkAllAsReadButton;
