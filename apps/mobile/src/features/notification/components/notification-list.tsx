import { NOTIFICATION_CATEGORY } from '@aido/api/vocabulary';
import { useLogger } from '@src/bootstrap/providers/di-context';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { createCheerMessageReportTarget } from '@src/features/social/moderation/domains/user-report.model';
import { useTrack } from '@src/shared/analytics';
import { DEFAULT_PAGE_SIZE } from '@src/shared/constants/page-size';
import { getErrorMessage } from '@src/shared/errors';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useWindowSizeClass } from '@src/shared/hooks/use-window-size-class';
import { useTranslation } from '@src/shared/i18n';
import { useLocalDate } from '@src/shared/providers/local-date-provider';
import {
  BadgeDuoIcon,
  BellDuoIcon,
  Box,
  Button,
  ChecklistDuoIcon,
  CrownDuoIcon,
  FriendsDuoIcon,
  HStack,
  InfiniteList,
  PILL_TABS_HEIGHT,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  ReminderDuoIcon,
  RepeatDuoIcon,
  ReportDuoIcon,
  Result,
  type StyledIcon,
  Text,
  TextSkeleton,
  WeatherDuoIcon,
} from '@src/shared/ui';
import { getAccessibilityActionProps } from '@src/shared/utils/accessibility-actions';
import { useQueryClient, useSuspenseInfiniteQuery, useMutation } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { type Href, useRouter } from 'expo-router';
import { type ReactNode, Suspense } from 'react';
import { ScrollView } from 'react-native';
import { match } from 'ts-pattern';

import { NOTIFICATION_LOG_EVENT } from '../constants/notification-log-events';
import { NotificationPolicy } from '../domains/notification.model';
import type { Notification, NotificationType } from '../domains/notification.model';
import { useIsPushReminderOff } from '../hooks/use-is-push-reminder-off';
import {
  useOpenNotificationDestination,
  useResolveNotificationDestination,
} from '../hooks/use-notification-destination';
import { useNotificationCategory } from '../hooks/use-notification-params';
import { refreshNotifications } from '../queries/notification-cache';
import { useMarkAsReadMutationOptions } from '../queries/notification.mutations';
import {
  type DateSectionKey,
  useGetNotificationsInfiniteQueryOptions,
} from '../queries/notification.queries';
import {
  findRootStackDetailHref,
  type NotificationDestination,
} from '../utils/notification-destination.view-model';
import { getNotificationLabelKey } from '../utils/notification.view-model';
import { MarkAllAsReadButton } from './mark-all-as-read-button';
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
                      <MarkAllAsReadButton />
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
  const handlePress = useSingleTap(() => onOpen(notification));

  return (
    <NotificationListRow.Link href={href}>
      <NotificationListRow
        figure={<NotificationFigure notification={notification} />}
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
  const navigate = useSingleTap(router.navigate);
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
      offsetTop={PILL_TABS_HEIGHT}
      title={t('list.empty')}
      button={<Button onPress={() => navigate(href)}>{label}</Button>}
    />
  );
}
NotificationList.Empty = NotificationListEmpty;

const KIND_ICON_SIZE = 24;
/** 알림 종류의 그림. 서버가 종류를 더하면 여기서 정해야 빌드가 된다 */
const KIND_ICONS = {
  WEATHER_MORNING: WeatherDuoIcon,
  WEATHER_EVENING: WeatherDuoIcon,
  WEEKLY_REPORT: ReportDuoIcon,
  MONTHLY_REPORT: ReportDuoIcon,
  AI_SUGGESTION: RepeatDuoIcon,
  DAILY_COMPLETE: BadgeDuoIcon,
  FRIEND_COMPLETED: BadgeDuoIcon,
  WEEKLY_ACHIEVEMENT: BadgeDuoIcon,
  PREMIUM_GRANT_ENDING: CrownDuoIcon,
  TODO_REMINDER: ChecklistDuoIcon,
  TODO_SHARED: ChecklistDuoIcon,
  WINBACK: ChecklistDuoIcon,
  MORNING_REMINDER: ReminderDuoIcon,
  EVENING_REMINDER: ReminderDuoIcon,
  LUNCH_NUDGE: ReminderDuoIcon,
  STREAK_AT_RISK: ReminderDuoIcon,
  SYSTEM_NOTICE: BellDuoIcon,
  ADMIN_BROADCAST: BellDuoIcon,
  ADMIN_TARGETED: BellDuoIcon,
  FOLLOW_NEW: FriendsDuoIcon,
  FOLLOW_ACCEPTED: FriendsDuoIcon,
  INVITE_JOINED: FriendsDuoIcon,
  INVITE_REWARDED: FriendsDuoIcon,
  INVITE_PROGRESS: FriendsDuoIcon,
  INVITE_QUALIFY_REMINDER: FriendsDuoIcon,
  NUDGE_RECEIVED: FriendsDuoIcon,
  NUDGE_REPLIED: FriendsDuoIcon,
  NUDGE_THANKED: FriendsDuoIcon,
  NUDGE_SUGGEST: FriendsDuoIcon,
  CHEER_RECEIVED: FriendsDuoIcon,
  SOCIAL_DIGEST: FriendsDuoIcon,
} as const satisfies Record<NotificationType, StyledIcon>;

/** 친구가 한 일이면 그 친구의 얼굴, 아니면 알림 종류의 그림이다. 탈퇴한 친구는 이름 없는 고양이로 남는다 */
function NotificationFigure({ notification }: { notification: Notification }) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(KIND_ICON_SIZE);
  const KindIcon = KIND_ICONS[notification.type];

  if (NotificationPolicy.isFromFriend(notification)) {
    return (
      <UserAvatar
        alt={notification.title}
        className="size-11"
        profileImage={notification.sender?.profileImage ?? null}
      />
    );
  }
  return (
    <Box className="size-11 items-center justify-center rounded-full bg-default">
      <KindIcon width={iconSize} height={iconSize} colorClassName="text-foreground" />
    </Box>
  );
}

// 목록이 한 번 부르고 행에 넘겨 행마다 게이트·mutation을 만들지 않는다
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
function useReportCheer({ receivedCheer }: Notification) {
  const { t } = useTranslation('moderation');
  const router = useRouter();
  const push = useSingleTap(router.push);

  if (receivedCheer == null) {
    return undefined;
  }

  return () => {
    const target = createCheerMessageReportTarget(receivedCheer);
    push({
      pathname: '/users/[userId]/report',
      params: {
        userId: target.targetUserId,
        name: receivedCheer.senderName ?? t('fallbackName'),
        targetType: target.targetType,
        targetId: target.targetId,
      },
    });
  };
}
