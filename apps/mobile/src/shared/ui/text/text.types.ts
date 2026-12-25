import type { ComponentProps } from 'react';
import type { Text as RNText } from 'react-native';
import type { VariantProps } from 'tailwind-variants';

import type { textVariants } from './text.variants';

export interface TextProps
  extends
    Omit<ComponentProps<typeof RNText>, 'allowFontScaling'>,
    VariantProps<typeof textVariants> {
  className?: string;
}

export type TextColor = NonNullable<TextProps['color']>;
export type HeadingProps = Omit<TextProps, 'size' | 'weight' | 'accessibilityRole'>;
