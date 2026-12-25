import type { TextProps as RNTextProps } from 'react-native';
import type { VariantProps } from 'tailwind-variants';

import type { textVariants } from './text.variants';

export interface TextProps
  extends Omit<RNTextProps, 'allowFontScaling'>, VariantProps<typeof textVariants> {
  className?: string;
}

export type TextColor = NonNullable<TextProps['color']>;
export type HeadingProps = Omit<TextProps, 'size' | 'weight' | 'accessibilityRole'>;
