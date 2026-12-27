import { View } from 'react-native';

import type { BoxProps } from './box.types';

export function Box({ flex, gap, style, ...props }: BoxProps) {
  return <View style={[flex != null && { flex }, gap != null && { gap }, style]} {...props} />;
}
