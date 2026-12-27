import type { NudgeReplyKind } from '@aido/api/vocabulary';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { NudgeInteractionPolicy } from '@src/features/social/nudge/domains/nudge-interaction.model';
import type { NudgeInteraction } from '@src/features/social/nudge/domains/nudge-interaction.model';
import { isNudgeDisabledError } from '@src/features/social/nudge/domains/todo-nudge.error';
import { refreshNudges } from '@src/features/social/nudge/queries/todo-nudge-cache';
import { useGetNudgeInteractionsInfiniteQueryOptions } from '@src/features/social/nudge/queries/todo-nudge.queries';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useWindowSizeClass } from '@src/shared/hooks/use-window-size-class';
import { useTranslation } from '@src/shared/i18n';
import { useLocalDate } from '@src/shared/providers/local-date-provider';
import {
  InfiniteList,
  PILL_TABS_HEIGHT,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  NotificationIllustration,
} from '@src/shared/ui';
import { useQueryClient, useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { type Href, useRouter } from 'expo-router';
import { match } from 'ts-pattern';

import { selectSentNudgeSections } from '../queries/notification.queries';
import { NotificationList } from './notification-list';
import { NotificationListRow } from './notification-list-row';

// 다른 기능의 utils/는 가져오지 않아 받은 쪽(콕 응답 화면)과 같은 키를 이 파일에 둔다
const NUDGE_REPLY_LABEL_KEYS = {
  STARTING: 'interaction.starting',
  THANKFUL: 'interaction.thankful',
  LATER: 'interaction.later',
} as const satisfies Record<NudgeReplyKind, string>;

export function SentNudgeList() {
  const todayKey = useTodayKey();
  const { currentTimezone } = useLocalDate();
  const {
    data: listItems,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery({
    ...useGetNudgeInteractionsInfiniteQueryOptions({ direction: 'sent' }),
    // 날짜가 바뀌면 다시 받지 않고 구역만 다시 나눈다
    select: selectSentNudgeSections({ todayDateKey: todayKey, timezone: currentTimezone }),
  });
  const queryClient = useQueryClient();
  const [isRefreshing, handleRefresh] = useRefresh(() => refreshNudges(queryClient));
  // 알림 행과 같이 좁은 화면에서만 길게 눌러 미리본다. 창 크기는 네이티브 구독이라 행마다 읽지 않는다
  const hasPreview = useWindowSizeClass() === 'compact';

  return (
    <InfiniteList
      data={listItems}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      isFetchNextPageError={isFetchNextPageError}
      fetchNextPage={fetchNextPage}
      refreshing={isRefreshing}
      onRefresh={handleRefresh}
      renderItem={({ item }) =>
        match(item)
          .with({ type: 'header' }, ({ section }) => (
            <NotificationList.SectionHeader section={section} />
          ))
          .with({ type: 'item' }, ({ entry }) => (
            <SentNudgeList.Item nudge={entry} hasPreview={hasPreview} />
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
      ListEmptyComponent={<SentNudgeList.Empty />}
      // 화면이 아래 safe area를 빼지 않아 iOS가 탭 막대·홈 인디케이터만큼 끝을 띄우고 행은 유리 밑으로 스크롤된다
      contentInsetAdjustmentBehavior="automatic"
      // 빈 안내만 칸을 채운다. 행이 있을 때도 채우면 짧은 목록이 iOS 자동 inset만큼 끌려 올라간 채 머문다
      contentContainerStyle={listItems.length === 0 ? { flexGrow: 1 } : { paddingBottom: 24 }}
    />
  );
}

function SentNudgeListItem({
  nudge,
  hasPreview,
}: {
  nudge: NudgeInteraction;
  hasPreview: boolean;
}) {
  const { t } = useTranslation('todo');
  const formatUserName = useFormatUserName();
  const detailHref: Href = { pathname: '/nudges/[nudgeId]', params: { nudgeId: nudge.id } };
  const router = useRouter();
  const openDetail = useNavigationTap(() => router.navigate(detailHref));
  const receiverName = formatUserName(nudge.receiverName, 'friend');
  const status = match(NudgeInteractionPolicy.getNudgeInteractionStatus(nudge))
    // 할 일 자리의 글이 이미 까닭이라 상태를 덧붙이지 않는다
    .with('UNAVAILABLE', () => null)
    .with('THANKED', () => t('interaction.thanked'))
    .with('COMPLETED', () => t('interaction.completed'))
    .with('REPLIED', () =>
      nudge.replyKind == null
        ? ''
        : t('interaction.replyStatus', { reply: t(NUDGE_REPLY_LABEL_KEYS[nudge.replyKind]) }),
    )
    .with('WAITING', () => t('interaction.waiting'))
    .exhaustive();

  return (
    <NotificationListRow.Link href={hasPreview ? detailHref : null}>
      <NotificationListRow
        left={
          <NotificationListRow.Avatar
            alt={receiverName}
            profileImage={nudge.receiverProfileImage}
          />
        }
        title={nudge.todoTitle ?? t('interaction.unavailableTodo')}
        body={status == null ? receiverName : `${receiverName} · ${status}`}
        createdAt={nudge.createdAt}
        onPress={openDetail}
      />
    </NotificationListRow.Link>
  );
}
SentNudgeList.Item = SentNudgeListItem;

SentNudgeList.Loading = NotificationList.Loading;

function SentNudgeListError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['notification', 'common']);
  const isListDisabled = isNudgeDisabledError(error);

  return (
    <QueryErrorFallback
      offsetTop={PILL_TABS_HEIGHT}
      title={t(
        isListDisabled ? 'notification:sentNudges.disabled' : 'notification:sentNudges.loadError',
      )}
      reset={reset}
    />
  );
}
SentNudgeList.Error = SentNudgeListError;

function SentNudgeListEmpty() {
  const { t } = useTranslation('notification');

  const router = useRouter();
  const openFriends = useNavigationTap(() => router.push('/friends'));

  return (
    <Result
      icon={<NotificationIllustration />}
      offsetTop={PILL_TABS_HEIGHT}
      title={t('sentNudges.empty')}
      button={<Result.Button onPress={openFriends}>{t('sentNudges.openFriends')}</Result.Button>}
    />
  );
}
SentNudgeList.Empty = SentNudgeListEmpty;
