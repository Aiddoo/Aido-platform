import type { FriendUser } from '@src/features/social/friend/domains/friend.model';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNow } from '@src/shared/hooks/use-now';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { HStack, PawIcon, Result, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import { NudgeCooldownPolicy } from '../domains/nudge-cooldown.model';
import { useGetRemindNudgeCooldownQueryOptions } from '../queries/todo-nudge.queries';

/** 오늘 할 일이 없는 친구에게 독촉 시트를 여는 버튼. 쿨다운 중이면 눌러지지 않고, 쿨다운이 끝나는 순간 다시 눌린다 */
export function FriendRemindNudgeAction({ friend }: { friend: FriendUser }) {
  const { t } = useTranslation(['todo', 'friend']);
  const fontScaledSize = useFontScaledSize();
  const { data: cooldownInfo } = useQuery(
    useGetRemindNudgeCooldownQueryOptions({ userId: friend.id }),
  );
  const router = useRouter();
  const push = useSingleTap(router.push);
  const now = useNow({ until: cooldownInfo?.cooldownEndsAt ?? null });
  const canNudge =
    cooldownInfo == null || NudgeCooldownPolicy.canNudgeAfterCooldown(cooldownInfo, now);

  const openRemindNudgeSheet = () =>
    push({
      pathname: '/users/[userId]/nudge',
      params: { userId: friend.id, name: friend.name ?? t('friend:fallbackName') },
    });

  return (
    <Result.Button
      color="primary"
      variant="weak"
      onPress={openRemindNudgeSheet}
      isDisabled={!canNudge}
    >
      <HStack gap={6} align="center">
        <Text size="b4" weight="semibold" color={canNudge ? 'default' : 'muted'}>
          {canNudge ? t('todo:friendTodo.nudge') : t('todo:friendTodo.alreadyNudged')}
        </Text>
        <PawIcon
          width={fontScaledSize(16)}
          height={fontScaledSize(16)}
          colorClassName={cn(canNudge ? 'text-main' : 'text-gray-5')}
        />
      </HStack>
    </Result.Button>
  );
}
