import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Button,
  HStack,
  PawIcon,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Skeleton } from 'heroui-native';

import { useNudgeId } from '../hooks/use-nudge-params';
import { useGetNudgeInteractionQueryOptions } from '../queries/todo-nudge.queries';

export function NudgeTodoButton() {
  const [nudgeId] = useNudgeId();
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const { data: nudge } = useSuspenseQuery(useGetNudgeInteractionQueryOptions({ nudgeId }));
  const router = useRouter();
  const openTodo = useSingleTap(() =>
    router.navigate({ pathname: '/todo/[todoId]', params: { todoId: nudge.todoId } }),
  );

  return (
    <Button
      variant="weak"
      color="dark"
      isDisabled={nudge.todoTitle == null}
      className="p-4"
      onPress={openTodo}
    >
      <HStack align="center" gap={12} className="w-full">
        <PawIcon
          width={fontScaledSize(28)}
          height={fontScaledSize(28)}
          colorClassName="text-main"
        />
        <VStack flex={1} gap={4}>
          <Text size="b3" weight="semibold" numberOfLines={3}>
            {nudge.todoTitle ?? t('interaction.unavailableTodo')}
          </Text>
          <Text size="e1" color="muted">
            {t(nudge.isTodoCompleted ? 'interaction.completed' : 'interaction.openTodo')}
          </Text>
        </VStack>
        <ArrowRightIcon
          width={fontScaledSize(18)}
          height={fontScaledSize(18)}
          colorClassName="text-gray-5"
        />
      </HStack>
    </Button>
  );
}

function NudgeTodoButtonLoading() {
  return (
    <HStack gap={12} align="center" className="p-4">
      <Skeleton className="size-7 rounded-full" />
      <VStack flex={1} gap={4}>
        <TextSkeleton size="b3" className="w-3/4" />
        <TextSkeleton size="e1" className="w-16" />
      </VStack>
    </HStack>
  );
}
NudgeTodoButton.Loading = NudgeTodoButtonLoading;
