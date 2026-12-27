import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { HStack } from '@src/shared/ui';
import { Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** 두 얼굴을 잇는 실. 얼굴은 양 끝에 놓인다 */
const THREAD = {
  width: 248,
  height: 76,
  lineWidth: 5,
  d: 'M60 44C84 60 104 58 118 44C130 31 126 18 117 20C106 23 110 45 128 49C146 53 162 32 190 40',
} as const;
/** 실의 밝은 결 */
const THREAD_GRAIN = { lineWidth: 2.5, dashes: '1.7 2.5', opacity: 0.5 } as const;
const SIZE = { width: THREAD.width, height: THREAD.height } as const;

interface ThreadedFacesProps extends Omit<ComponentProps<typeof HStack>, 'children'> {
  myProfileImage: string | null;
  friendProfileImage: string | null;
}

/** 실 한 가닥으로 이어진 나와 친구. 장식이라 화면 읽기에서 빠진다 */
export function ThreadedFaces({
  myProfileImage,
  friendProfileImage,
  style,
  ...props
}: ThreadedFacesProps) {
  const threadColor = useResolvedColor('text-accent');
  const grainColor = useResolvedColor('text-accent-foreground');

  return (
    <HStack
      justify="between"
      style={[SIZE, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      {...props}
    >
      <Svg {...SIZE} style={StyleSheet.absoluteFill}>
        <Path d={THREAD.d} fill="none" stroke={threadColor} strokeWidth={THREAD.lineWidth} />
        <Path
          d={THREAD.d}
          fill="none"
          stroke={grainColor}
          strokeWidth={THREAD_GRAIN.lineWidth}
          strokeDasharray={THREAD_GRAIN.dashes}
          strokeOpacity={THREAD_GRAIN.opacity}
        />
      </Svg>
      <UserAvatar alt="" className="size-19" profileImage={myProfileImage} />
      <UserAvatar alt="" className="size-19" profileImage={friendProfileImage} />
    </HStack>
  );
}

function ThreadedFacesLoading({
  style,
  ...props
}: Omit<ComponentProps<typeof HStack>, 'children'>) {
  return (
    <HStack justify="between" style={[SIZE, style]} {...props}>
      <Skeleton className="size-19 rounded-full" />
      <Skeleton className="size-19 rounded-full" />
    </HStack>
  );
}
ThreadedFaces.Loading = ThreadedFacesLoading;
