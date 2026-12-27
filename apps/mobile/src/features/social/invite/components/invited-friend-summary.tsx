import { NudgeAvailabilityPolicy } from '@src/shared/domains/nudge-availability.model';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  HStack,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Text,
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

/** 받는 동안과 받은 뒤가 같은 종이 카드다 */
const SUMMARY_CLASS_NAME = 'rounded-3xl bg-surface pt-2 pb-2.5';
const HEADER_CLASS_NAME = 'min-h-11 pr-4 pl-4.5';

/** 화면 스크롤 안에 있어 가상화 목록을 쓰지 않는다 */
export function InvitedFriendSummary() {
  const { t } = useTranslation('invite');
  const { data: invitedFriendSummary } = useSuspenseInfiniteQuery(
    useGetInvitedFriendSummaryInfiniteQueryOptions(),
  );
  const now = useMinuteNow();
  const router = useRouter();
  const openInvitedFriends = useNavigationTap(() =>
    router.push({
      pathname: '/friends/invite/invitees',
      params: { view: 'all' satisfies InvitedFriendsView },
    }),
  );

  return (
    <VStack className={SUMMARY_CLASS_NAME}>
      <HStack align="center" justify="between" gap={12} className={HEADER_CLASS_NAME}>
        <Text size="b1" weight="bold" accessibilityRole="header" className="shrink">
          {t('friendList.title')}
        </Text>
        {invitedFriendSummary.totalCount > 0 && (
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
    <VStack className={SUMMARY_CLASS_NAME} accessibilityState={{ busy: true }}>
      <HStack align="center" className={HEADER_CLASS_NAME}>
        <TextSkeleton size="b1" className="w-24" />
      </HStack>
      {range(3).map((index) => (
        <InvitedFriendRow.Loading key={index} />
      ))}
    </VStack>
  );
}
InvitedFriendSummary.Loading = InvitedFriendSummaryLoading;

/** 초대가 꺼졌으면 화면이 한 번에 알려 여기서는 자리를 비운다 */
function InvitedFriendSummaryError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('invite');

  if (isInviteDisabledError(error)) {
    return null;
  }

  return <QueryErrorFallback title={t('friendList.loadFailed')} reset={reset} placement="inline" />;
}
InvitedFriendSummary.Error = InvitedFriendSummaryError;

function InvitedFriendSummaryEmpty() {
  const { t } = useTranslation('invite');

  return (
    <Text size="b3" color="muted" className="px-4.5 pt-0.5 pb-2.5">
      {t('friendList.emptyTitle')}
    </Text>
  );
}
InvitedFriendSummary.Empty = InvitedFriendSummaryEmpty;
