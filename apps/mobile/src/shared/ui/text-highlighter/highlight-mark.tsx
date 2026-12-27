import { ANIMATION } from '@src/shared/constants/animation';
import { useEffect } from 'react';
import {
  cancelAnimation,
  Easing,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Group, LinearGradient, Rect, RoundedRect } from 'react-native-skia';

interface TextFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface HighlightMarkProps {
  /** 칠할 글의 자리. 아직 재지 못했으면 null이다 */
  textFrame: TextFrame | null;
  startColor: string;
  endColor: string;
}

// 글자가 줄 칸의 아래쪽에 놓여 위를 더 줄인다
const MARK = { bleedX: 4, insetTop: 2, radius: 8, opacity: 0.42 } as const;
const GLEAM = { width: 36, opacity: 0.7 } as const;
// 'transparent'는 투명한 검정이라 가장자리가 회색으로 뜬다
// oxlint-disable-next-line aido/no-raw-color -- 지나가는 빛이라 테마와 상관없이 흰색이다
const GLEAM_COLORS = ['#ffffff00', '#ffffff', '#ffffff00'];

const GLEAM_START = { x: 0, y: 0 };
const GLEAM_END = { x: GLEAM.width, y: 0 };

/** 읽힌 글을 왼쪽부터 한 번 칠하고 빛이 한 번 지나간다. 모션 줄이기면 바로 다 칠해져 있다 */
export function HighlightMark({ textFrame, startColor, endColor }: HighlightMarkProps) {
  const frame = useSharedValue<TextFrame>({ x: 0, y: 0, width: 0, height: 0 });
  const painted = useSharedValue(0);
  const gleam = useSharedValue(0);
  const isMeasured = textFrame != null;

  useEffect(() => {
    if (textFrame == null) {
      return;
    }
    const next = {
      x: textFrame.x - MARK.bleedX,
      y: textFrame.y + MARK.insetTop,
      width: textFrame.width + MARK.bleedX * 2,
      height: textFrame.height - MARK.insetTop,
    };
    const current = frame.get();
    // 이어서 쓴 글("내일" 뒤의 "3시")은 칠하던 마커가 옆으로 늘어난다. 자리가 바뀌면 바로 옮긴다
    const isExtended = current.width > 0 && current.x === next.x && current.y === next.y;
    frame.set(isExtended ? withTiming(next, { duration: ANIMATION.durationMs.normal }) : next);
  }, [frame, textFrame]);

  useEffect(() => {
    if (!isMeasured) {
      return;
    }
    painted.set(
      withTiming(1, { duration: ANIMATION.durationMs.slow, easing: Easing.out(Easing.cubic) }),
    );
    gleam.set(
      withDelay(
        ANIMATION.delayMs.long,
        withTiming(1, {
          duration: ANIMATION.durationMs.emphasis,
          easing: Easing.inOut(Easing.quad),
        }),
      ),
    );

    return () => {
      cancelAnimation(painted);
      cancelAnimation(gleam);
    };
  }, [gleam, isMeasured, painted]);

  const x = useDerivedValue(() => frame.get().x);
  const y = useDerivedValue(() => frame.get().y);
  const height = useDerivedValue(() => frame.get().height);
  const width = useDerivedValue(() => frame.get().width * painted.get());
  // `vec()`은 부를 때마다 네이티브 점을 만든다. 움직이는 동안 쌓이지 않게 평범한 객체로 넘긴다
  const gradientStart = useDerivedValue(() => ({ x: frame.get().x, y: frame.get().y }));
  const gradientEnd = useDerivedValue(() => ({
    x: frame.get().x + frame.get().width,
    y: frame.get().y + frame.get().height,
  }));
  const markShape = useDerivedValue(() => ({
    rect: {
      x: frame.get().x,
      y: frame.get().y,
      width: frame.get().width * painted.get(),
      height: frame.get().height,
    },
    rx: MARK.radius,
    ry: MARK.radius,
  }));
  const gleamTransform = useDerivedValue(() => [
    { translateX: frame.get().x - GLEAM.width + gleam.get() * (frame.get().width + GLEAM.width) },
  ]);

  return (
    <>
      <Group opacity={MARK.opacity}>
        <RoundedRect x={x} y={y} width={width} height={height} r={MARK.radius}>
          <LinearGradient start={gradientStart} end={gradientEnd} colors={[startColor, endColor]} />
        </RoundedRect>
      </Group>
      <Group clip={markShape} opacity={GLEAM.opacity}>
        <Group transform={gleamTransform}>
          <Rect x={0} y={y} width={GLEAM.width} height={height}>
            <LinearGradient start={GLEAM_START} end={GLEAM_END} colors={GLEAM_COLORS} />
          </Rect>
        </Group>
      </Group>
    </>
  );
}
