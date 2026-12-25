import { NudgeAvailabilityPolicy } from '@src/shared/domains/nudge-availability.model';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  H4,
  HStack,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  SettingsListGroup,
  TextButton,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { useRouter } from 'expo-router';

import { isInviteDisabledError } from '../domains/invite.error';
import { InvitedFriendPolicy } from '../domains/invited-friend.model';
import { useGetInvitedFriendSummaryInfiniteQueryOptions } from '../queries/invite.queries';
import type { InvitedFriendsView } from '../schemas/invite-params.schema';
import { InvitedFriendRow } from './invited-friend-row';

/** 화면 스크롤 안에 있어 가상화 목록을 쓰지 않는다 */
export function InvitedFriendSummary() {
  const { t } = useTranslation('invite');
  const { data: invitedFriendSummary } = useSuspenseInfiniteQuery(
    useGetInvitedFriendSummaryInfiniteQueryOptions(),
  );
  const now = useMinuteNow();
  const router = useRouter();
  const openInvitedFriends = useSingleTap(() =>
    router.push({
      pathname: '/friends/invite/invitees',
      params: { view: 'all' satisfies InvitedFriendsView },
    }),
  );

  return (
    <VStack gap={8}>
      <HStack align="center" justify="between" className="min-h-8">
        <H4>{t('friendList.title')}</H4>
        {invitedFriendSummary.hasMore && (
          <TextButton
            testID="invitees-see-all"
            variant="arrow"
            size="sm"
            onPress={openInvitedFriends}
          >
            {t('friendList.seeAll', { count: invitedFriendSummary.totalCount })}
          </TextButton>
        )}
      </HStack>

      {invitedFriendSummary.invitedFriends.length === 0 ? (
        <InvitedFriendSummary.Empty />
      ) : (
        <VStack accessibilityRole="list">
          {invitedFriendSummary.invitedFriends.map((friend) => (
            <InvitedFriendRow
              key={friend.id}
              friend={friend}
              nudgeState={NudgeAvailabilityPolicy.getState(friend.remindNudgeAvailability, now)}
              daysUntilExpiry={InvitedFriendPolicy.findDaysUntilExpiry(friend, now)}
            />
          ))}
        </VStack>
      )}
    </VStack>
  );
}

function InvitedFriendSummaryLoading() {
  return (
    <VStack gap={8} accessibilityState={{ busy: true }}>
      <Box className="min-h-8 justify-center">
        <TextSkeleton size="t3" className="w-28" />
      </Box>
      {range(3).map((index) => (
        <InvitedFriendRow.Loading key={index} />
      ))}
    </VStack>
  );
}
InvitedFriendSummary.Loading = InvitedFriendSummaryLoading;

function InvitedFriendSummaryError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('invite');

  if (isInviteDisabledError(error)) {
    return <InvitedFriendSummary.Unavailable />;
  }

  return <QueryErrorFallback title={t('friendList.loadFailed')} reset={reset} placement="inline" />;
}
InvitedFriendSummary.Error = InvitedFriendSummaryError;

function InvitedFriendSummaryUnavailable() {
  const { t } = useTranslation('invite');

  return (
    <Box className="min-h-[200px] justify-center">
      <Result placement="inline" pose="disconnected" title={t('friendList.unavailable')} />
    </Box>
  );
}
InvitedFriendSummary.Unavailable = InvitedFriendSummaryUnavailable;

function InvitedFriendSummaryEmpty() {
  const { t } = useTranslation('invite');

  return <SettingsListGroup.Empty title={t('friendList.emptyTitle')} />;
}
InvitedFriendSummary.Empty = InvitedFriendSummaryEmpty;
