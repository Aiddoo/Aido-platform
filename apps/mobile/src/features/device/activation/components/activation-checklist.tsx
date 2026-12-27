import { INVITEE_REWARDS } from '@aido/api/vocabulary';
import { useFeedAction } from '@src/features/planning/todo/hooks/use-feed-params';
import { InviteRewardPolicy } from '@src/features/social/invite/domains/invite-reward.model';
import { InvitePolicy } from '@src/features/social/invite/domains/invite.model';
import { useIsInviteAvailable } from '@src/features/social/invite/hooks/use-is-invite-available';
import { useOpenMyInvite } from '@src/features/social/invite/hooks/use-open-my-invite';
import { useGetInviteQueryOptions } from '@src/features/social/invite/queries/invite.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import { Box, CheckIcon, HeightReveal, HStack, Text, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQuery } from '@tanstack/react-query';
import { Chip, PressableFeedback, Surface } from 'heroui-native';

import { useActivationChecklist } from '../hooks/use-activation-checklist';

interface ActivationChecklistProps {
  className?: string;
}

export function ActivationChecklist({ className }: ActivationChecklistProps) {
  const { t } = useTranslation(['todo', 'invite']);
  const { steps, isVisible } = useActivationChecklist();
  const isInviteAvailable = useIsInviteAvailable();
  // 초대 요약은 카드가 보이고 기능이 켜진 걸 확인한 뒤에만 부른다(꺼져 있으면 서버가 거절한다)
  const { data: invite } = useQuery({
    ...useGetInviteQueryOptions(),
    enabled: isInviteAvailable && isVisible,
    throwOnError: false,
  });
  const openMyInvite = useOpenMyInvite();
  const [, setFeedAction] = useFeedAction();
  // 위젯·딥링크의 할 일 추가 요청과 같은 길로 피드가 추가 시트를 연다
  const requestAddTodo = useNavigationTap(() => setFeedAction('add-todo'));

  return (
    <HeightReveal isOpen={isVisible}>
      <Surface
        className={cn('gap-3', className)}
        accessibilityLabel={t('activation.accessibilityLabel')}
      >
        <VStack gap={2}>
          <Text size="b2" weight="semibold">
            {t('activation.title')}
          </Text>
          <Text size="b4" color="muted">
            {t('activation.description')}
          </Text>
        </VStack>

        <ActivationStep
          label={t('activation.createTodo')}
          isCompleted={steps.hasCreatedTodo}
          onPress={requestAddTodo}
        />
        <ActivationStep label={t('activation.completeTodo')} isCompleted={steps.hasCompletedTodo} />
        {/* 친구 초대는 선택 단계다. 앞의 두 단계를 끝내면 초대 전이라도 체크리스트를 마친다 */}
        {isInviteAvailable && (
          <ActivationStep
            label={t('invite:entry.checklistStep')}
            isCompleted={invite != null && InvitePolicy.hasInvitedAnyone(invite)}
            reward={t('invite:entry.checklistReward', {
              days: InviteRewardPolicy.getPremiumDays(INVITEE_REWARDS),
            })}
            onPress={() => openMyInvite('activation_checklist')}
          />
        )}
      </Surface>
    </HeightReveal>
  );
}

interface ActivationStepProps {
  label: string;
  isCompleted: boolean;
  /** 단계를 마치면 받는 보상. 단계 이름 아래 칩으로 보여 큰 글자에서도 이름을 좁히지 않는다 */
  reward?: string;
  /** 눌러 바로 시작하는 단계만 넘긴다. 끝낸 단계는 눌리지 않는다 */
  onPress?: () => void;
}

function ActivationStep({ label, isCompleted, reward, onPress }: ActivationStepProps) {
  const { t } = useTranslation('todo');
  const status = isCompleted ? t('activation.completed') : t('activation.incomplete');
  const hasReward = reward != null && !isCompleted;
  const accessibilityLabel = t('activation.stepAccessibilityLabel', {
    label: hasReward ? `${label}, ${reward}` : label,
    status,
  });

  const contents = (
    <HStack gap={10} align={hasReward ? 'start' : 'center'}>
      <ActivationStepIndicator isCompleted={isCompleted} />
      <VStack flex={1} gap={6} align="start">
        <Text size="b3" color={isCompleted ? 'muted' : 'default'} textBreakStrategy="highQuality">
          {label}
        </Text>
        {/* 눌리는 단계 안이라 Pressable인 Chip이 탭을 가로채지 않게 한다 */}
        {hasReward && (
          <Chip size="sm" variant="soft" pointerEvents="none" className="max-w-full">
            <Chip.Label
              lineBreakStrategyIOS="hangul-word"
              textBreakStrategy="highQuality"
              className="shrink"
            >
              {reward}
            </Chip.Label>
          </Chip>
        )}
      </VStack>
    </HStack>
  );

  if (onPress == null) {
    return (
      <Box
        accessible
        accessibilityRole="text"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: isCompleted }}
      >
        {contents}
      </Box>
    );
  }
  return (
    <PressableFeedback
      isDisabled={isCompleted}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: isCompleted, disabled: isCompleted }}
    >
      {contents}
    </PressableFeedback>
  );
}

interface ActivationStepIndicatorProps {
  isCompleted: boolean;
}

// 두 상태의 크기와 테두리를 같게 둬 행이 움직이지 않는다
function ActivationStepIndicator({ isCompleted }: ActivationStepIndicatorProps) {
  const fontScaledSize = useFontScaledSize();
  const size = fontScaledSize(24);
  const checkSize = fontScaledSize(14);

  return (
    <Box
      style={{ width: size, height: size }}
      className={cn(
        'items-center justify-center rounded-full border-[1.5px]',
        isCompleted ? 'border-accent bg-accent' : 'border-outline',
      )}
    >
      {isCompleted && (
        <CheckIcon width={checkSize} height={checkSize} colorClassName="text-accent-foreground" />
      )}
    </Box>
  );
}
