import { useMyMascotCoat } from '@src/features/identity/user/hooks/use-my-mascot-coat';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { Box, Mascot, StopIcon, type StyledIcon, Text, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { tv } from '@src/shared/utils/tv';
import { PressableFeedback } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';
import { Easing } from 'react-native-reanimated';
import type { VariantProps } from 'tailwind-variants';

export const RECORD_BUTTON_GAP = 8;
// 아이콘만 있는 버튼이라 원(누름 칸)은 고정이고 안의 아이콘만 글꼴 단계를 따른다(ui.md). 큰 단계에서 원이 커져 옆 버튼과 어긋나지 않는다
const RECORD_BUTTON_SIZE = 56;
const RECORD_BUTTON_ICON_SIZE = 24;
/** 라벨에서 버튼 위까지 */
export const RECORD_BUTTON_LABEL_CLEARANCE = RECORD_BUTTON_GAP + RECORD_BUTTON_SIZE;
/** 큰 글자에서 라벨이 줄어드는 한계. 옆 칸 라벨과 기준선이 함께 바뀐다 */
export const RECORD_BUTTON_LABEL_MIN_SCALE = 0.8;
/** 크기가 다른 녹음 버튼들이 같은 비율로 눌린다 */
const RECORD_BUTTON_PRESS = {
  scale: {
    value: 0.97,
    timingConfig: { duration: 120, easing: Easing.bezier(0.23, 1, 0.32, 1) },
    // 기본은 작은 버튼일수록 더 줄어든다(52pt면 0.83)
    ignoreScaleCoefficient: true,
  },
};

const circleVariants = tv({
  base: 'items-center justify-center rounded-full',
  variants: {
    variant: { primary: 'bg-accent', plain: '' },
    isDisabled: { true: 'opacity-50' },
  },
  defaultVariants: { variant: 'plain' },
});

const iconVariants = tv({
  variants: { variant: { primary: 'text-accent-foreground', plain: 'text-foreground' } },
  defaultVariants: { variant: 'plain' },
});

interface CircleProps
  extends
    Omit<ComponentProps<typeof PressableFeedback>, 'children'>,
    Pick<VariantProps<typeof circleVariants>, 'variant'> {
  label: string;
  Icon: StyledIcon;
  /** 켜진 상태를 색으로 보인다. 강조 글자색이다 */
  isSelected?: boolean;
}

/** 원 버튼과 그 아래 이름 한 줄. `RecordButtonRow` 안에 둔다 */
export function RecordButton({ label, ...circleProps }: CircleProps) {
  return (
    <RecordButton.Column
      label={
        <Text
          size="e1"
          color="muted"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={RECORD_BUTTON_LABEL_MIN_SCALE}
        >
          {label}
        </Text>
      }
    >
      <RecordButton.Circle label={label} {...circleProps} />
    </RecordButton.Column>
  );
}

/** 가운데 고양이 양옆의 버튼들. 아래를 맞춰 이름 줄이 나란하다 */
export function RecordButtonRow({ children }: { children: ReactNode }) {
  return <Box className="w-full max-w-90 flex-row items-end">{children}</Box>;
}

function RecordButtonColumn({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <VStack flex={1} align="center" gap={RECORD_BUTTON_GAP}>
      {children}
      {label}
    </VStack>
  );
}
RecordButton.Column = RecordButtonColumn;

function RecordButtonCircle({
  label,
  Icon,
  variant,
  isSelected = false,
  className,
  style,
  ...pressableProps
}: CircleProps) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(RECORD_BUTTON_ICON_SIZE);

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={label}
      animation={RECORD_BUTTON_PRESS}
      style={[{ width: RECORD_BUTTON_SIZE, height: RECORD_BUTTON_SIZE }, style]}
      {...pressableProps}
      className={cn(
        circleVariants({ variant, isDisabled: pressableProps.isDisabled === true }),
        className,
      )}
    >
      <Icon
        width={iconSize}
        height={iconSize}
        colorClassName={cn(iconVariants({ variant }), isSelected && 'text-accent-soft-foreground')}
      />
    </PressableFeedback>
  );
}
RecordButton.Circle = RecordButtonCircle;

const STOP_ICON_SIZE = 28;

/** 실뭉치를 든 고양이가 곧 끝내기 버튼이다. 그림에 글자가 없어 이름은 화면 읽기로만 읽힌다 */
function RecordButtonFinish({
  label,
  className,
  ...pressableProps
}: Omit<CircleProps, 'variant' | 'Icon' | 'isSelected'>) {
  const coat = useMyMascotCoat();

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={label}
      animation={RECORD_BUTTON_PRESS}
      {...pressableProps}
      className={cn('items-center', pressableProps.isDisabled === true && 'opacity-50', className)}
    >
      <Mascot pose="holding" coat={coat} className="h-32" />
      {/* 실뭉치의 가운데는 그림 높이의 4분의 3쯤이다 */}
      <Box className="absolute inset-x-0 top-1/2 bottom-0 items-center justify-center">
        <StopIcon
          width={STOP_ICON_SIZE}
          height={STOP_ICON_SIZE}
          colorClassName="text-accent-foreground"
        />
      </Box>
    </PressableFeedback>
  );
}
RecordButton.Finish = RecordButtonFinish;
