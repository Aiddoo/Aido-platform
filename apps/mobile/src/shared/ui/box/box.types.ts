import type { ComponentProps } from 'react';
import type { View } from 'react-native';

export interface BoxProps extends ComponentProps<typeof View> {
  flex?: number;
  gap?: number;
}
