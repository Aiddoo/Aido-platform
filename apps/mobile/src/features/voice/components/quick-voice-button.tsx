import { useMyMascotCoat } from '@src/features/identity/user/hooks/use-my-mascot-coat';
import { useIsAnimationActive } from '@src/shared/hooks/use-is-animation-active';
import { useTranslation } from '@src/shared/i18n';
import {
  CheckmarkIcon,
  IconCircle,
  Mascot,
  MicIcon,
  PawIcon,
  StopIcon,
  type StyledIcon,
} from '@src/shared/ui';
import { getAccessibilityActionProps } from '@src/shared/utils/accessibility-actions';
import { PressableFeedback } from 'heroui-native';
import { type ComponentProps, useEffect } from 'react';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { match } from 'ts-pattern';

import { QUICK_VOICE_BUTTON_HEIGHT } from '../constants/voice.constants';
import type { QuickVoiceAction } from '../domains/quick-voice.model';

const BREATH = { count: 3, halfMs: 1_100, scale: 1.04 } as const;
const BADGE_ICON_SIZE = 16;

interface QuickVoiceButtonProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'isDisabled' | 'accessibilityLabel' | 'onLongPress'
> {
  /** 누르면 하는 일. 기다리는 일만 있으면 null이고 눌리지 않는다 */
  action: QuickVoiceAction | null;
  /** 길게 눌러 오래 녹음한다. 화면 읽기에서는 동작으로 고른다 */
  onLongPress: () => void;
}

/** 말을 듣는 내 고양이. 크기는 글자 크기와 상관없이 같다 */
export function QuickVoiceButton({ action, onLongPress, ...props }: QuickVoiceButtonProps) {
  const { t } = useTranslation('voice');
  const coat = useMyMascotCoat();
  const breathStyle = useBreathStyle({ isResting: action === 'listen' });

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={match(action)
        .with('listen', null, () => t('button.label'))
        .with('stop', () => t('actions.stop'))
        .with('finish', () => t('actions.finish'))
        .exhaustive()}
      accessibilityState={{ disabled: action == null, busy: action == null }}
      {...getAccessibilityActionProps(
        action === 'listen'
          ? [{ name: 'record-long', label: t('actions.recordLong'), onAction: onLongPress }]
          : [],
      )}
      isDisabled={action == null}
      onLongPress={onLongPress}
      testID="quick-voice-button"
      {...props}
    >
      <Animated.View style={breathStyle}>
        <Mascot pose="holding" coat={coat} style={{ height: QUICK_VOICE_BUTTON_HEIGHT }} />
      </Animated.View>
      <IconCircle
        tone="plain"
        className="absolute right-0 bottom-0 size-8 border-2 border-background bg-accent"
        icon={match(action)
          .with('listen', () => <QuickVoiceButton.Icon Icon={MicIcon} />)
          .with('stop', () => <QuickVoiceButton.Icon Icon={StopIcon} />)
          .with('finish', () => <QuickVoiceButton.Icon Icon={CheckmarkIcon} />)
          .with(null, () => <QuickVoiceButton.Icon Icon={PawIcon} />)
          .exhaustive()}
      />
    </PressableFeedback>
  );
}

function QuickVoiceButtonIcon({ Icon }: { Icon: StyledIcon }) {
  return (
    <Icon
      width={BADGE_ICON_SIZE}
      height={BADGE_ICON_SIZE}
      colorClassName="text-accent-foreground"
    />
  );
}
QuickVoiceButton.Icon = QuickVoiceButtonIcon;

/** 쉬는 동안 세 번만 숨을 쉬고 멈춘다. 계속 움직이면 배터리를 쓰고 목록을 보는 눈을 끈다 */
function useBreathStyle({ isResting }: { isResting: boolean }) {
  const isBreathing = useIsAnimationActive() && isResting;
  const scale = useSharedValue(1);

  useEffect(() => {
    if (!isBreathing) {
      return;
    }
    const breath = { duration: BREATH.halfMs, easing: Easing.inOut(Easing.quad) };
    scale.set(
      withRepeat(
        withSequence(withTiming(BREATH.scale, breath), withTiming(1, breath)),
        BREATH.count,
      ),
    );

    return () => {
      cancelAnimation(scale);
      scale.set(1);
    };
  }, [isBreathing, scale]);

  return useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
}
