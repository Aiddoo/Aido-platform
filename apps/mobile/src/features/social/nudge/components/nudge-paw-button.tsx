import { ANIMATION } from '@src/shared/constants/animation';
import { type EffectLevel, useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { Box, CheckIcon, IconButton, PawIcon } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';
import Animated, {
  LayoutAnimationConfig,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

const PAW_ICON_SIZE = 16;
const CHECK_ICON_SIZE = 10;

const TAP_SPRING = { mass: 1, stiffness: 520, damping: 20 } as const;
/** 발이 가장 깊이 내려온 모습 */
const TAPPED_PAW = { translateY: 5, rotate: '-16deg', scale: 0.86 } as const;

/** 발이 한 번 톡 내려왔다가 튀어 돌아온다 */
function tapEntering() {
  'worklet';
  const tapDown = { duration: ANIMATION.durationMs.fast };
  return {
    initialValues: { transform: [{ translateY: 0 }, { rotate: '0deg' }, { scale: 1 }] },
    animations: {
      transform: [
        {
          translateY: withSequence(
            withTiming(TAPPED_PAW.translateY, tapDown),
            withSpring(0, TAP_SPRING),
          ),
        },
        {
          rotate: withSequence(
            withTiming(TAPPED_PAW.rotate, tapDown),
            withSpring('0deg', TAP_SPRING),
          ),
        },
        { scale: withSequence(withTiming(TAPPED_PAW.scale, tapDown), withSpring(1, TAP_SPRING)) },
      ],
    },
  };
}

const TAP_ENTERING = {
  full: tapEntering,
  light: undefined,
  still: undefined,
} as const satisfies Record<EffectLevel, typeof tapEntering | undefined>;

interface NudgePawButtonProps extends Omit<ComponentProps<typeof IconButton>, 'icon'> {
  /** 이미 보냈으면 색이 빠진 발바닥에 체크가 붙는다 */
  isSent?: boolean;
}

/** 콕 찌르기 발바닥 버튼. 할 일 콕과 친구 콕이 같은 모양을 쓴다 */
export function NudgePawButton({ isSent = false, isDisabled, ...props }: NudgePawButtonProps) {
  const fontScaledSize = useFontScaledSize();
  const effectLevel = useEffectLevel();
  const pawSize = fontScaledSize(PAW_ICON_SIZE);
  const isFaint = isSent || isDisabled === true;

  return (
    <IconButton
      {...props}
      isDisabled={isDisabled}
      accessibilityState={{ ...props.accessibilityState, disabled: isDisabled === true }}
      icon={
        // 처음부터 보낸 콕은 움직임 없이 보낸 모습이다
        <LayoutAnimationConfig skipEntering>
          <Animated.View
            key={isSent ? 'sent' : 'ready'}
            entering={isSent ? TAP_ENTERING[effectLevel] : undefined}
            className={cn(
              'size-7 items-center justify-center rounded-full bg-accent-soft',
              isFaint && 'bg-default',
            )}
          >
            <PawIcon
              width={pawSize}
              height={pawSize}
              colorClassName={cn('text-accent-soft-foreground', isFaint && 'text-muted')}
            />
            {isSent && (
              <Box className="absolute -right-1 -bottom-1 rounded-full bg-background p-px">
                <CheckIcon
                  width={fontScaledSize(CHECK_ICON_SIZE)}
                  height={fontScaledSize(CHECK_ICON_SIZE)}
                  colorClassName="text-muted"
                />
              </Box>
            )}
          </Animated.View>
        </LayoutAnimationConfig>
      }
    />
  );
}
