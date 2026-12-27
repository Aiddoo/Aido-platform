import { ANIMATION } from '@src/shared/constants/animation';
import { Box, Button, Text, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { type ComponentProps, useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

/** 고양이가 하는 말. 꼬리는 오른쪽 아래의 고양이를 가리킨다 */
export function QuickVoiceBubble({ className, children, ...props }: ComponentProps<typeof VStack>) {
  return (
    <Animated.View entering={FadeIn.duration(ANIMATION.durationMs.fast)}>
      <VStack
        gap={12}
        className={cn(
          'rounded-3xl border border-separator bg-overlay px-4 py-4 shadow-[0px_6px_24px_rgba(0,0,0,0.12)] dark:shadow-[0px_6px_24px_rgba(0,0,0,0.5)]',
          className,
        )}
        {...props}
      >
        {children}
        <Box
          pointerEvents="none"
          className="absolute right-9 -bottom-[7px] size-3 rotate-45 border-r border-b border-separator bg-overlay"
        />
      </VStack>
    </Animated.View>
  );
}

/** 말이 끝난 뒤 알리는 한 줄. 화면 읽기에 한 번 읽어 준다 */
function QuickVoiceBubbleMessage({
  children,
  className,
  ...props
}: Omit<ComponentProps<typeof Text>, 'children'> & { children: string }) {
  useEffect(() => {
    AccessibilityInfo.announceForAccessibilityWithOptions(children, { queue: true });
  }, [children]);

  return (
    <Text
      size="b2"
      weight="semibold"
      numberOfLines={3}
      className={cn('shrink', className)}
      {...props}
    >
      {children}
    </Text>
  );
}
QuickVoiceBubble.Message = QuickVoiceBubbleMessage;

/** 말풍선 안의 작은 버튼 하나(되돌리기, 다시 열기) */
function QuickVoiceBubbleAction({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="secondary"
      size="sm"
      className={cn('ml-auto shrink-0', className)}
      {...props}
    />
  );
}
QuickVoiceBubble.Action = QuickVoiceBubbleAction;
