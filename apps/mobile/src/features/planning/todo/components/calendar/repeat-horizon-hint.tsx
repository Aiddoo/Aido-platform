import { CoachmarkPopover } from '@src/features/device/coachmark/components/coachmark-popover';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  getTouchTargetInset,
  HintPopoverContent,
  HStack,
  InfoIcon,
  RepeatIcon,
  Text,
} from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { Popover, PressableFeedback } from 'heroui-native';
import { useState } from 'react';

import { useFeedDateKey } from '../../hooks/use-feed-params';
import { selectHasActiveRepeat, useGetTodoOverviewQueryOptions } from '../../queries/todo.queries';

/** 안내 한 줄(가장 작은 글꼴 단계에서 b4가 바뀌는 e1의 줄 18). 가로는 글자 폭이라 넓히지 않는다 */
const HINT_LINE_HEIGHT = 18;
const HINT_HIT_SLOP = {
  top: getTouchTargetInset(HINT_LINE_HEIGHT),
  bottom: getTouchTargetInset(HINT_LINE_HEIGHT),
};

interface RepeatHorizonHintProps {
  /** 먼저 뜰 자동 화면(알림 화면·새로운 기능)이 남았으면 false라 안내를 미룬다. 눌러서 연 설명은 기다리지 않는다 */
  shouldShowHint?: boolean;
}

/** 스스로 뜨는 안내는 달을 넘기면 닫히고, 읽을 틈 없이 넘긴 경우에는 본 것으로 남기지 않아 멈춘 달에서 다시 열린다 */
export function RepeatHorizonHint({ shouldShowHint = true }: RepeatHorizonHintProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const [selectedDateKey] = useFeedDateKey();
  const { data: hasActiveRepeat = false } = useQuery({
    ...useGetTodoOverviewQueryOptions(),
    select: selectHasActiveRepeat,
  });
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const info = {
    title: t('repeat.horizonInfo.title'),
    description: t('repeat.horizonInfo.description'),
    Icon: RepeatIcon,
    placement: 'bottom',
    align: 'start',
    avoidCollisions: true,
  } as const;

  return (
    <Box>
      <CoachmarkPopover
        kind="repeat-horizon"
        {...info}
        isEnabled={hasActiveRepeat}
        shouldAutoOpen={shouldShowHint}
        isPassThrough
        isDismissed={isInfoOpen}
        dismissKey={selectedDateKey}
      />
      <Popover isOpen={isInfoOpen} onOpenChange={setIsInfoOpen}>
        <Popover.Trigger asChild>
          <PressableFeedback
            hitSlop={HINT_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={t('repeat.horizonInfo.label')}
            testID="repeat-horizon-hint"
          >
            <HStack gap={4} align="center" className="shrink">
              <RepeatIcon
                width={fontScaledSize(14)}
                height={fontScaledSize(14)}
                colorClassName="text-muted"
                faceColorClassName="text-accent-face-muted"
              />
              <Text size="b4" color="muted" className="shrink">
                {t('repeat.horizonHint')}
              </Text>
              <InfoIcon
                width={fontScaledSize(16)}
                height={fontScaledSize(16)}
                colorClassName="text-muted"
                faceColorClassName="text-accent-face-muted"
              />
            </HStack>
          </PressableFeedback>
        </Popover.Trigger>
        <HintPopoverContent {...info} />
      </Popover>
    </Box>
  );
}
