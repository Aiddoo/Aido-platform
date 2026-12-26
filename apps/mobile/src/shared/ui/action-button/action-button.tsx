import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { cn } from '@src/shared/utils/cn';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

import type { StyledIcon } from '../icon/create-styled-icon';
import { Text } from '../text/text';
import { getTouchTargetInset } from '../touch-target/touch-target';

const ICON_SIZE = 16;
const ICON_FONT_SCALE_RATIO = 0.3;

/** 칩 최소 높이(min-h-8). 가로는 글자 폭이라 44를 넘고 옆 칩과 겹치지 않게 위아래만 넓힌다 */
const CHIP_HEIGHT_PT = 32;
const HIT_SLOP = {
  top: getTouchTargetInset(CHIP_HEIGHT_PT),
  bottom: getTouchTargetInset(CHIP_HEIGHT_PT),
};

interface ActionButtonProps extends Omit<ComponentProps<typeof PressableFeedback>, 'children'> {
  icon: ReactNode;
  label: string;
  isActive?: boolean;
  /** `outline`은 여럿 중 하나를 고르는 칩, `filled`는 이미 정한 값을 보이는 회색 칩이다 */
  variant?: 'outline' | 'filled';
  labelClassName?: string;
  /** 아이콘만 보인다. 이름은 스크린 리더가 읽는다 */
  isIconOnly?: boolean;
}

export function ActionButton({
  icon,
  label,
  isActive = false,
  variant = 'outline',
  labelClassName,
  isIconOnly = false,
  hitSlop = HIT_SLOP,
  className,
  ...props
}: ActionButtonProps) {
  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={hitSlop}
      className={cn(
        'min-h-8 flex-row items-center gap-1.5 rounded-full border px-3 py-1',
        variant === 'outline' && !isActive && 'border-gray-3',
        variant === 'outline' && isActive && 'border-main/30 bg-main/10',
        variant === 'filled' && 'border-transparent bg-gray-2 px-2.5',
        isIconOnly && 'min-w-8 justify-center px-0',
        className,
      )}
      {...props}
    >
      {icon}
      {!isIconOnly && (
        <Text
          size="e1"
          weight="medium"
          tone={isActive ? 'brand' : 'neutral'}
          shade={variant === 'filled' ? 8 : 6}
          className={labelClassName}
        >
          {label}
        </Text>
      )}
    </PressableFeedback>
  );
}

/** 칩과 같은 높이로 자리를 잡아 카테고리를 읽은 뒤 칩 줄이 밀리지 않게 한다 */
function ActionButtonLoading({ className }: { className?: string }) {
  return <Skeleton className={cn('h-8 w-24 rounded-full', className)} />;
}
ActionButton.Loading = ActionButtonLoading;

function ActionButtonIcon({
  Icon: IconComponent,
  colorClassName,
}: {
  Icon: StyledIcon;
  colorClassName: string;
}) {
  const fontScaledSize = useFontScaledSize();
  const size = fontScaledSize(ICON_SIZE, ICON_FONT_SCALE_RATIO);

  return <IconComponent width={size} height={size} colorClassName={colorClassName} />;
}
ActionButton.Icon = ActionButtonIcon;

export type { ActionButtonProps };
