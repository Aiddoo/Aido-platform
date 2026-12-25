import type { ReactNode } from 'react';
import type { TextProps as RNTextProps } from 'react-native';

import type { TextSize } from './text-metrics';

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
type TextWeight = 'normal' | 'medium' | 'semibold' | 'bold';
type TextAlign = 'left' | 'center' | 'right';

export interface TextProps extends Omit<RNTextProps, 'style'> {
  tone?: TextTone;
  shade?: TextShade;
  weight?: TextWeight;
  size?: TextSize;
  align?: TextAlign;
  strikethrough?: boolean;
  underline?: boolean;
  className?: string;
  style?: RNTextProps['style'];
  children?: ReactNode;
}

export type HeadingProps = Omit<TextProps, 'size' | 'weight' | 'accessibilityRole'>;
