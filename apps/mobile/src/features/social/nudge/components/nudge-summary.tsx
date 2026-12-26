import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { formatRelativeTimeLabel } from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Box,
  HStack,
  PawIcon,
  Spacing,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQueries } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { PressableFeedback, Skeleton } from 'heroui-native';

import { type NudgeInteraction, NudgeInteractionPolicy } from '../domains/nudge-interaction.model';
import { useNudgeId } from '../hooks/use-nudge-params';
import { useGetNudgeInteractionQueryOptions } from '../queries/todo-nudge.queries';
import { formatNudgeUserName } from '../utils/nudge-user-name.view-model';

const TODO_ICON_SIZE = 24;
const ARROW_ICON_SIZE = 18;

/** 콕 하나. 친구가 남긴 말이 주인공이고, 어느 할 일에 받은 콕인지 그 아래에 둔다 */
export function NudgeSummary() {
  const [nudgeId] = useNudgeId();
  const { t } = useTranslation('todo');
  const dateFormatContext = useDateFormatContext();
  const now = useMinuteNow();
  const [{ data: nudge }, { data: me }] = useSuspenseQueries({
    queries: [useGetNudgeInteractionQueryOptions({ nudgeId }), useGetMeQueryOptions()],
  });
  const isReceived = NudgeInteractionPolicy.isReceivedBy(nudge, me.id);
  const friend = isReceived
    ? {
        name: formatNudgeUserName(nudge.senderName, nudge.senderUserTag),
        profileImage: nudge.senderProfileImage,
      }
    : {
        name: formatNudgeUserName(nudge.receiverName, nudge.receiverUserTag),
        profileImage: nudge.receiverProfileImage,
      };

  return (
    // 얼굴이 카드 윗변에 반쯤 걸친다
    <Box className="pt-8">
      <VStack className="rounded-3xl bg-surface px-3.5 pt-10 pb-3.5">
        <Text size="b4" weight="semibold" color="muted" align="center">
          {t(isReceived ? 'interaction.from' : 'interaction.to', {
            name: friend.name,
            time: formatRelativeTimeLabel(nudge.createdAt, now, dateFormatContext),
          })}
        </Text>
        <Spacing size={6} />
        <Text size="t2" weight="bold" align="center" className="px-2">
          {nudge.message ?? t('interaction.encouragementTitle')}
        </Text>
        <Spacing size={20} />
        <TodoLink nudge={nudge} />
      </VStack>
      <UserAvatar
        alt={friend.name}
        className="absolute top-0 size-16 self-center"
        profileImage={friend.profileImage}
      />
    </Box>
  );
}

/** 할 일을 볼 수 없게 됐으면 그렇게 알리고 눌리지 않는다 */
function TodoLink({ nudge }: { nudge: NudgeInteraction }) {
  const { t } = useTranslation('todo');
  const router = useRouter();
  const fontScaledSize = useFontScaledSize();
  const openTodo = useNavigationTap(() =>
    router.navigate({ pathname: '/todo/[todoId]', params: { todoId: nudge.todoId } }),
  );
  const isUnavailable = nudge.todoTitle == null;
  const iconSize = fontScaledSize(TODO_ICON_SIZE);
  const arrowSize = fontScaledSize(ARROW_ICON_SIZE);

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityHint={isUnavailable ? undefined : t('interaction.openTodo')}
      isDisabled={isUnavailable}
      onPress={openTodo}
      className={cn(
        'min-h-14 flex-row items-center gap-3 rounded-field bg-default px-4 py-2',
        isUnavailable && 'opacity-disabled',
      )}
    >
      <PawIcon
        width={iconSize}
        height={iconSize}
        colorClassName={cn('text-muted', nudge.isTodoCompleted && 'text-accent')}
      />
      <VStack flex={1}>
        <Text size="b2" weight="semibold" numberOfLines={3}>
          {nudge.todoTitle ?? t('interaction.unavailableTodo')}
        </Text>
        {nudge.isTodoCompleted && (
          <Text size="b4" color="muted">
            {t('interaction.completed')}
          </Text>
        )}
      </VStack>
      <ArrowRightIcon width={arrowSize} height={arrowSize} colorClassName="text-muted" />
    </PressableFeedback>
  );
}

function NudgeSummaryLoading() {
  return (
    <Box className="pt-8">
      <VStack className="rounded-3xl bg-surface px-3.5 pt-10 pb-3.5">
        <TextSkeleton size="b4" className="w-32 self-center" />
        <Spacing size={6} />
        <TextSkeleton size="t2" className="w-3/4 self-center" />
        <Spacing size={20} />
        <HStack align="center" gap={12} className="min-h-14 rounded-field bg-default px-4 py-2">
          <TextSkeleton size="b2" className="w-1/2" />
        </HStack>
      </VStack>
      <Skeleton className="absolute top-0 size-16 self-center rounded-full" />
    </Box>
  );
}
NudgeSummary.Loading = NudgeSummaryLoading;
