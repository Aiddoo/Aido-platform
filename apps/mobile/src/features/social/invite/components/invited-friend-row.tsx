import { INVITE_QUALIFICATION, REDEMPTION_REJECTION_REASON } from '@aido/api/vocabulary';
import { UserList } from '@src/features/identity/user/components/user-list';
import { formatUserHashtag } from '@src/features/identity/user/utils/user-tag.view-model';
import { RemindNudgeButton } from '@src/features/social/nudge/components/remind-nudge-button';
import { useExplainSentNudge } from '@src/features/social/nudge/hooks/use-explain-sent-nudge';
import { formatYearAwareDateLabel } from '@src/shared/date/format/date-format';
import type { NudgeAvailabilityState } from '@src/shared/domains/nudge-availability.model';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Box, CheckIcon } from '@src/shared/ui';
import { useRouter } from 'expo-router';
import type { ComponentProps } from 'react';
import { match, P } from 'ts-pattern';

import { type InvitedFriend, InvitedFriendPolicy } from '../domains/invited-friend.model';

const CHECK_ICON_SIZE = 18;

interface InvitedFriendRowProps extends Omit<
  ComponentProps<typeof UserList.Item>,
  'displayName' | 'subtitle' | 'userTag' | 'profileImage' | 'actions'
> {
  friend: InvitedFriend;
  /** 목록이 한 번 읽은 지금으로 정한 값 둘. 줄마다 시각을 구독하지 않는다 */
  nudgeState: NudgeAvailabilityState;
  daysUntilExpiry: number | null;
}

/** 초대한 친구 한 사람. 발자국까지 며칠 남았는지가 이름 바로 아래에 있다 */
export function InvitedFriendRow({
  friend,
  nudgeState,
  daysUntilExpiry,
  ...props
}: InvitedFriendRowProps) {
  const { t } = useTranslation('invite');
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const expiredLabel = t('friendList.expired', { days: INVITE_QUALIFICATION.EXPIRE_AFTER_DAYS });

  const status = match(InvitedFriendPolicy.getPawPrintState(friend))
    .with('stamped', () =>
      formatYearAwareDateLabel(friend.qualifiedAt ?? friend.joinedAt, todayKey, dateFormatContext),
    )
    .with('waiting', () =>
      match(daysUntilExpiry)
        .with(null, () => null)
        .with(0, () => expiredLabel)
        .otherwise((count) => t('friendList.daysLeft', { count })),
    )
    .with('excluded', () =>
      match(friend.rejectionReason)
        .with(REDEMPTION_REJECTION_REASON.EXPIRED, () => expiredLabel)
        .with(REDEMPTION_REJECTION_REASON.INVITER_MONTHLY_CAP, () => t('friendList.monthlyCapped'))
        .with(P.nullish, () => t('friendList.excluded'))
        .exhaustive(),
    )
    .with('unknown', () =>
      t('friendList.joined', {
        date: formatYearAwareDateLabel(friend.joinedAt, todayKey, dateFormatContext),
      }),
    )
    .exhaustive();
  const hashtag = formatUserHashtag(friend.userTag);

  return (
    <UserList.Item
      displayName={friend.name ?? friend.userTag}
      subtitle={status == null ? hashtag : `${hashtag} · ${status}`}
      profileImage={friend.profileImage}
      actions={match(InvitedFriendPolicy.getPawPrintState(friend))
        .with('stamped', () => <StampedMark />)
        // 친구가 아니거나 오늘 할 일이 있으면 재촉할 일이 없어 버튼을 두지 않는다
        .with('waiting', () =>
          nudgeState === 'UNAVAILABLE' ? undefined : (
            <NudgeButton friend={friend} state={nudgeState} />
          ),
        )
        .with('excluded', 'unknown', () => undefined)
        .exhaustive()}
      {...props}
    />
  );
}

function InvitedFriendRowLoading() {
  return <UserList.Item.Loading hasSubtitle />;
}
InvitedFriendRow.Loading = InvitedFriendRowLoading;

function StampedMark() {
  const { t } = useTranslation('invite');
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(CHECK_ICON_SIZE);

  return (
    <Box accessible accessibilityRole="image" accessibilityLabel={t('friendList.stampedLabel')}>
      <CheckIcon width={iconSize} height={iconSize} colorClassName="text-accent" />
    </Box>
  );
}

/** 초대한 친구에게는 할 말을 적을 수 있게 콕 시트를 연다 */
function NudgeButton({ friend, state }: { friend: InvitedFriend; state: NudgeAvailabilityState }) {
  const router = useRouter();
  const push = useSingleTap(router.push);
  const explainSentNudge = useExplainSentNudge();
  const name = friend.name ?? friend.userTag;

  return (
    <RemindNudgeButton
      name={name}
      state={state}
      onPress={() => {
        if (state === 'SENT') {
          explainSentNudge(friend.remindNudgeAvailability);
          return;
        }
        push({ pathname: '/users/[userId]/nudge', params: { userId: friend.id, name } });
      }}
    />
  );
}
