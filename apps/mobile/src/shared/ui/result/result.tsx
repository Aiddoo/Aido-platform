import { cn } from '@src/shared/utils/cn';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { use } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Box } from '../box/box';
import { Button } from '../button/button';
import type { ButtonProps } from '../button/button.types';
import { Mascot } from '../mascot/mascot';
import { Spacing } from '../spacing/spacing';
import { Text } from '../text/text';
import { VStack } from '../v-stack/v-stack';
import { getResultOffset } from './get-result-offset';
import type { ResultProps } from './result.types';

/** 비었거나 못 찾았거나 못 불러온 화면의 한 가지 틀. 그림 하나, 제목 한 줄, 다음에 할 일 하나를 넣는다 */
export function Result({
  title,
  description,
  button,
  pose = 'seated',
  placement = 'screen',
  offsetTop = 0,
  tone = 'neutral',
  className,
  style,
  ...props
}: ResultProps) {
  const screenOffset = useScreenOffset(offsetTop);
  const isInline = placement === 'inline';
  const isOnSky = tone === 'onSky';

  return (
    <VStack
      align="center"
      {...props}
      className={cn('px-6 pb-5', isInline && 'pt-5', className)}
      style={[!isInline && { paddingTop: screenOffset }, style]}
    >
      <Mascot pose={pose} className={cn('h-24', isInline && 'h-18')} />
      <Spacing size={isInline ? 12 : 16} />
      <Text
        size={isInline ? 'b1' : 't3'}
        weight="bold"
        align="center"
        color={isOnSky ? 'onSky' : 'default'}
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        textBreakStrategy="highQuality"
      >
        {title}
      </Text>
      {description != null && description.length > 0 && (
        <>
          <Spacing size={4} />
          <Text
            size={isInline ? 'b4' : 'b3'}
            align="center"
            color={isOnSky ? 'onSky' : 'muted'}
            textBreakStrategy="highQuality"
          >
            {description}
          </Text>
        </>
      )}
      {button != null && (
        <Box className={cn('w-full items-center pt-5', isInline && 'pt-4')}>{button}</Box>
      )}
    </VStack>
  );
}

/** 안내 아래 행동. 그림과 제목보다 무겁지 않게 글자만큼 넓고, 짧은 말도 버튼으로 보이게 폭 128은 지킨다 */
function ResultButton({ className, ...props }: ButtonProps) {
  return <Button size="md" className={cn('min-w-32 px-5', className)} {...props} />;
}
Result.Button = ResultButton;

function useScreenOffset(offsetTop: number) {
  const { height: windowHeight } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  // 헤더를 숨긴 화면에서는 0이거나 값이 없다
  const headerHeight = Math.max(use(HeaderHeightContext) ?? 0, top);

  return getResultOffset({ windowHeight, headerHeight, offsetTop });
}
