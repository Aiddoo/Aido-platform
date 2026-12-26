import {
  type NudgeAvailability,
  NudgeAvailabilityPolicy,
} from '@src/shared/domains/nudge-availability.model';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useNow } from '@src/shared/hooks/use-now';
import { useTranslation } from '@src/shared/i18n';
import { Button, CheckIcon, PawIcon, Result } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useRouter } from 'expo-router';

import type { NudgeReceiver } from './nudge-bottom-sheet';

const ICON_SIZE = 18;

interface FriendRemindNudgeActionProps {
  receiver: NudgeReceiver;
  availability: NudgeAvailability;
}

/** 오늘 할 일이 없는 친구에게 독촉 시트를 여는 버튼. 이미 보냈으면 눌러지지 않고, 다시 보낼 수 있는 순간 다시 눌린다 */
export function FriendRemindNudgeAction({ receiver, availability }: FriendRemindNudgeActionProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const now = useNow({ until: availability.availableAt });
  const state = NudgeAvailabilityPolicy.getState(availability, now);

  // 비공개 할 일만 있는 친구처럼 보이는 할 일이 없어도 보낼 수 없을 때가 있다
  if (state === 'UNAVAILABLE') {
    return null;
  }

  const isSent = state === 'SENT';
  const Icon = isSent ? CheckIcon : PawIcon;
  const iconSize = fontScaledSize(ICON_SIZE);

  return (
    <Result.Button
      isDisabled={isSent}
      onPress={() =>
        push({
          pathname: '/users/[userId]/nudge',
          params: { userId: receiver.id, name: receiver.displayName },
        })
      }
    >
      <Button.Label>{t(isSent ? 'friendTodo.alreadyNudged' : 'friendTodo.nudge')}</Button.Label>
      <Icon
        width={iconSize}
        height={iconSize}
        colorClassName={cn('text-accent-soft-foreground', isSent && 'text-muted')}
      />
    </Result.Button>
  );
}
