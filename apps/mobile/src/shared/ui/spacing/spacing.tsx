import type { ComponentProps } from 'react';
import { View } from 'react-native';

export interface SpacingProps extends ComponentProps<typeof View> {
  size: number;
}

export function Spacing({ size, style, ...props }: SpacingProps) {
  return <View style={[{ height: size }, style]} {...props} />;
}
