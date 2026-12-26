import { Button, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';

interface SkyButtonProps extends Omit<ComponentProps<typeof Button>, 'children' | 'variant'> {
  children: string;
}

/** 하늘은 테마와 상관없이 낮·밤으로 바뀌어, 버튼도 테마 색 대신 날씨 카드와 같은 반투명 흰 면에 흰 글자다 */
export function SkyButton({
  children,
  size = 'lg',
  isDisabled = false,
  className,
  ...props
}: SkyButtonProps) {
  return (
    <Button
      size={size}
      className={cn('min-w-32 bg-on-sky/20', className)}
      isDisabled={isDisabled}
      {...props}
    >
      <Text
        size={size === 'md' ? 'b3' : 'b2'}
        weight="semibold"
        color="onSky"
        align="center"
        className={cn(isDisabled && 'opacity-60')}
      >
        {children}
      </Text>
    </Button>
  );
}
