import { useFontScale } from '@src/shared/providers/font-scale-provider';
import type { NativeStackNavigationOptions } from 'expo-router';
import { useResolveClassNames } from 'uniwind';

import { getTextMetrics } from '../text/text-metrics';

interface UseStackScreenOptionsInput {
  hasContentBackground?: boolean;
}

/** 네이티브 Stack 헤더의 공통 screenOptions. 버튼·제목 배치는 iOS(iPhone Duo 레일 포함)에 맡긴다. */
export function useStackScreenOptions({
  hasContentBackground = false,
}: UseStackScreenOptionsInput = {}): NativeStackNavigationOptions {
  const { backgroundColor } = useResolveClassNames('bg-background');
  const { color, fontFamily } = useResolveClassNames('font-bold text-foreground');
  const { fontScale } = useFontScale();
  const tintColor = typeof color === 'string' ? color : undefined;

  return {
    headerShown: true,
    headerShadowVisible: false,
    headerStyle: { backgroundColor },
    headerTintColor: tintColor,
    headerTitleAlign: 'center',
    headerTitleStyle: {
      fontFamily,
      fontSize: getTextMetrics('b2', fontScale).fontSize,
      color: tintColor,
    },
    headerBackButtonDisplayMode: 'minimal',
    ...(hasContentBackground && { contentStyle: { backgroundColor } }),
  };
}
