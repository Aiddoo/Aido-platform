import { cn } from '@src/shared/utils/cn';
import { tv } from '@src/shared/utils/tv';
import { PressableFeedback } from 'heroui-native';
import type { ReactNode } from 'react';
import type { ViewProps } from 'react-native';
import type { VariantProps } from 'tailwind-variants';

import { Box } from '../box/box';
import { ListRowArrow } from './list-row-arrow';
import { ListRowTexts } from './list-row-texts';

const listRowVariants = tv({
  variants: {
    verticalPadding: {
      small: 'py-1',
      medium: 'py-2',
      large: 'py-4',
    },
    horizontalPadding: {
      none: '',
      medium: 'px-4',
    },
    isDisabled: {
      true: 'opacity-disabled',
    },
  },

  defaultVariants: {
    verticalPadding: 'medium',
    horizontalPadding: 'none',
  },
});

export interface ListRowProps
  extends Omit<ViewProps, 'children'>, VariantProps<typeof listRowVariants> {
  left?: ReactNode;
  contents: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  /** 글이 여러 줄이 되는 줄에서 왼쪽을 첫 줄 높이에 둘 때 `top` */
  leftAlignment?: 'top' | 'center';
  className?: string;
}

export function ListRow({
  left,
  contents,
  right,
  verticalPadding,
  horizontalPadding,
  leftAlignment = 'center',
  isDisabled,
  onPress,
  className,
  ...props
}: ListRowProps) {
  const rowClassName = cn(
    'flex-row items-center gap-3',
    listRowVariants({ verticalPadding, horizontalPadding, isDisabled }),
    className,
  );
  const columns = (
    <>
      {left && <Box className={cn(leftAlignment === 'top' && 'self-start')}>{left}</Box>}
      <Box className="flex-1">{contents}</Box>
      {right && <Box>{right}</Box>}
    </>
  );

  if (onPress == null) {
    return (
      <Box className={rowClassName} {...props}>
        {columns}
      </Box>
    );
  }

  return (
    <PressableFeedback
      accessibilityRole="button"
      isDisabled={isDisabled}
      onPress={onPress}
      className={rowClassName}
      {...props}
    >
      {columns}
    </PressableFeedback>
  );
}

// `.Loading`을 단 부속은 함수 선언이어야 TS가 그 속성을 안다
ListRow.Texts = ListRowTexts;
ListRow.Arrow = ListRowArrow;
