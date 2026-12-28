import { Button as HeroButton, Spinner, useButton, useThemeColor } from 'heroui-native';

import { Box } from '../box/box';
import { getTouchTargetInset } from '../touch-target/touch-target';
import type { ButtonLabelProps, ButtonProps } from './button.types';
import { buttonContentVariants, buttonLabelVariants, buttonVariants } from './button.variants';

const SMALL_BUTTON_HEIGHT_PT = 36;

const SPINNER_COLORS = {
  primary: 'accent-foreground',
  secondary: 'accent-soft-foreground',
  tertiary: 'default-foreground',
  danger: 'danger-foreground',
} as const;

export function Button({
  children,
  variant = 'primary',
  size = 'lg',
  isDisabled = false,
  isLoading = false,
  accessibilityLabel,
  accessibilityState,
  hitSlop,
  className,
  ...props
}: ButtonProps) {
  const spinnerColor = useThemeColor(SPINNER_COLORS[variant]);
  const isInactive = isDisabled || isLoading;
  // 보내는 동안 폼이 비활성이 되어도 누른 버튼의 색을 지킨다
  const hasDisabledFace = isDisabled && !isLoading;
  const isTextOnly = typeof children === 'string';

  return (
    <HeroButton
      {...props}
      variant={hasDisabledFace ? 'tertiary' : variant}
      size={size}
      feedbackVariant="scale"
      isDisabled={isInactive}
      // TalkBack은 숨긴 글자를 읽지 않아 기다리는 동안 버튼 이름이 사라진다
      accessibilityLabel={accessibilityLabel ?? (isLoading && isTextOnly ? children : undefined)}
      accessibilityState={{ ...accessibilityState, disabled: isInactive, busy: isLoading }}
      aria-busy={isLoading || props['aria-busy']}
      hitSlop={hitSlop ?? (size === 'sm' ? getTouchTargetInset(SMALL_BUTTON_HEIGHT_PT) : undefined)}
      className={buttonVariants({ variant, size, hasDisabledFace, isLoading, className })}
    >
      <Box className={buttonContentVariants({ size, isLoading, isTextOnly })}>
        {isTextOnly ? <ButtonLabel>{children}</ButtonLabel> : children}
      </Box>
      {isLoading && (
        <Box className="absolute inset-0 items-center justify-center">
          <Spinner size="sm" color={spinnerColor} />
        </Box>
      )}
    </HeroButton>
  );
}

/** 아이콘과 나란히 둘 때 직접 쓴다 */
function ButtonLabel({ className, ...props }: ButtonLabelProps) {
  const { size, isDisabled } = useButton();

  return (
    <HeroButton.Label
      lineBreakStrategyIOS="hangul-word"
      className={buttonLabelVariants({ size, isDisabled, className })}
      {...props}
    />
  );
}

Button.Label = ButtonLabel;
