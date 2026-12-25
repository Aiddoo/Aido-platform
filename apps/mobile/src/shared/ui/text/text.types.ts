import type { TextProps as RNTextProps } from 'react-native';
import type { VariantProps } from 'tailwind-variants';

import type { textVariants } from './text.variants';

export type TextTone =
  | 'neutral'
  | 'brand'
  | 'danger'
  | 'warning'
  | 'success'
  | 'info'
  | 'white'
  | 'onSky';
export type TextShade = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export interface TextProps
  extends Omit<RNTextProps, 'allowFontScaling'>, VariantProps<typeof textVariants> {
  className?: string;
  tone?: TextTone;
  shade?: TextShade;
}

export type TextColor = NonNullable<TextProps['color']>;
export type HeadingProps = Omit<TextProps, 'size' | 'weight' | 'accessibilityRole'>;
