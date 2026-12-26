import { Easing, Extrapolation, interpolate } from 'react-native-reanimated';

export interface HeartPoint {
  x: number;
  y: number;
}

/** 창에서 잰 자리 */
export interface HeartRect extends HeartPoint {
  width: number;
  height: number;
}

/** 하트가 휘어 날아가는 길 */
export interface HeartRoad {
  start: HeartPoint;
  control: HeartPoint;
  end: HeartPoint;
}

export interface HeartFlight {
  /** 길을 감싸는 캔버스의 자리. 화면 전체를 덮지 않는다 */
  frame: HeartRect;
  /** 캔버스 안의 길. 하트 단추가 보이지 않으면 없고 하트는 누른 자리에 머문다 */
  road: HeartRoad | null;
  /** 캔버스 안에서 하트가 처음 그려지는 자리 */
  start: HeartPoint;
}

/** 24×24 칸 안의 하트. 하트 단추의 그림과 같은 모양이다 */
export const HEART_PATH =
  'M12 20.3C6.3 16.6 3.3 13.3 3.3 9.5A4.7 4.7 0 0 1 12 7a4.7 4.7 0 0 1 8.7 2.5c0 3.8-3 7.1-8.7 10.8Z';
/** 하트에 감긴 실 결. 달력의 실뭉치와 같은 방향이다 */
export const HEART_WINDING_PATH =
  'M2 9.6Q10 4.2 21 12.6M2 13.4Q10 7.6 19.4 16.4M3 17.4Q9 11.4 16.4 19.8M7 5Q15 3.4 22.4 8.8';
/** 24×24 칸에서 하트의 가운데. 이 점이 길을 따라간다 */
export const HEART_CENTER: HeartPoint = { x: 12, y: 12.6 };

const HEART_VIEW_SIZE = 24;
const HEART_SIZE_PT = { drawn: 68, landed: 19 } as const;
/** 부푼 하트와 휜 길이 캔버스 밖으로 잘리지 않는 여유 */
const FRAME_PADDING_PT = 64;

/** 두 번 누른 뒤 하트의 시간표(ms) */
const HEART_TIME = {
  drawn: 270,
  peak: 340,
  filled: 430,
  leave: 500,
  landed: 820,
  end: 880,
} as const;
/** 날지 않는 하트는 떠날 때부터 제자리에서 사라진다 */
const HEART_STAY_END_MS = 680;

const PEAK_SCALE = 1.14;
const TILT_DEGREES = { start: -9, midway: -22 } as const;
/** 길 가운데가 옆과 위로 부푸는 정도 */
const ROAD_BEND = { sideRatio: 0.28, riseRatio: 0.2, minRise: 8, maxRise: 26 } as const;

/** 떠난 자리에서 따라오다 하트에 감겨 들어가는 실 끝 */
const TAIL = { length: 0.55, steps: 14, waves: 18, waveHeight: 3, hiddenEdge: 0.01 } as const;

export function getHeartFlightDurationMs(road: HeartRoad | null): number {
  return road == null ? HEART_STAY_END_MS : HEART_TIME.end;
}

interface CreateHeartFlightOptions {
  /** 하트를 그릴 수 있는 면. 하트의 자리는 이 면의 왼쪽 위에서 잰다 */
  stage: HeartRect;
  tap: HeartPoint;
  /** 하트 단추의 그림 */
  button: HeartRect;
  /** 쓰는 칸의 위 끝. 이 아래의 단추는 가려져 있다 */
  composerTop: number;
}

/** 창에서 잰 자리로 캔버스와 길을 정한다 */
export function createHeartFlight({
  stage,
  tap,
  button,
  composerTop,
}: CreateHeartFlightOptions): HeartFlight {
  const target = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
  const isTargetVisible =
    stage.y <= target.y &&
    target.y <= Math.min(stage.y + stage.height, composerTop) &&
    stage.x <= target.x &&
    target.x <= stage.x + stage.width;
  const end = isTargetVisible ? target : tap;
  const left = Math.min(tap.x, end.x) - FRAME_PADDING_PT;
  const top = Math.min(tap.y, end.y) - FRAME_PADDING_PT;
  const start = { x: tap.x - left, y: tap.y - top };

  return {
    frame: {
      x: left - stage.x,
      y: top - stage.y,
      width: Math.abs(tap.x - end.x) + FRAME_PADDING_PT * 2,
      height: Math.abs(tap.y - end.y) + FRAME_PADDING_PT * 2,
    },
    start,
    road: isTargetVisible ? createRoad(start, { x: end.x - left, y: end.y - top }) : null,
  };
}

function createRoad(start: HeartPoint, end: HeartPoint): HeartRoad {
  const rise = Math.min(
    ROAD_BEND.maxRise,
    Math.abs(end.x - start.x) * ROAD_BEND.riseRatio + ROAD_BEND.minRise,
  );

  return {
    start,
    control: {
      x: (start.x + end.x) / 2 + (end.y - start.y) * ROAD_BEND.sideRatio,
      y: Math.min(start.y, end.y) - rise,
    },
    end,
  };
}

function getRoadPoint({ start, control, end }: HeartRoad, progress: number): HeartPoint {
  'worklet';
  const rest = 1 - progress;

  return {
    x: rest * rest * start.x + 2 * rest * progress * control.x + progress * progress * end.x,
    y: rest * rest * start.y + 2 * rest * progress * control.y + progress * progress * end.y,
  };
}

function getRoadProgress(timeMs: number): number {
  'worklet';
  const progress = interpolate(
    timeMs,
    [HEART_TIME.leave, HEART_TIME.landed],
    [0, 1],
    Extrapolation.CLAMP,
  );

  return Easing.inOut(Easing.cubic)(progress);
}

interface HeartPose extends HeartPoint {
  rotateRadians: number;
  /** 24×24 칸에 곱하는 배율 */
  scale: number;
}

/** 이 순간 하트의 자리·기울기·크기 */
export function getHeartPose({ road, start }: HeartFlight, timeMs: number): HeartPose {
  'worklet';
  const progress = road == null ? 0 : getRoadProgress(timeMs);
  const { x, y } = road == null ? start : getRoadPoint(road, progress);
  const swell = interpolate(
    timeMs,
    [HEART_TIME.drawn, HEART_TIME.peak, HEART_TIME.filled],
    [1, PEAK_SCALE, 1],
    Extrapolation.CLAMP,
  );
  const settle = interpolate(
    timeMs,
    [0, HEART_TIME.filled],
    [TILT_DEGREES.start, 0],
    Extrapolation.CLAMP,
  );
  const degrees = settle + TILT_DEGREES.midway * Math.sin(progress * Math.PI);
  const sizePt = HEART_SIZE_PT.drawn + (HEART_SIZE_PT.landed - HEART_SIZE_PT.drawn) * progress;

  return {
    x,
    y,
    rotateRadians: (degrees * Math.PI) / 180,
    scale: (sizePt * swell) / HEART_VIEW_SIZE,
  };
}

interface HeartPaint {
  /** 실이 그린 테두리의 길이(0~1) */
  outline: number;
  /** 하트를 채운 색의 진하기 */
  fill: number;
  /** 하트에 감긴 실의 길이(0~1) */
  winding: number;
  opacity: number;
}

/** 이 순간 하트가 얼마나 그려지고 감겼는지 */
export function getHeartPaint({ road }: HeartFlight, timeMs: number): HeartPaint {
  'worklet';
  const fadeOut =
    road == null
      ? [HEART_TIME.leave, HEART_STAY_END_MS]
      : [HEART_TIME.landed - 20, HEART_TIME.landed + 40];

  return {
    outline: Easing.out(Easing.cubic)(Math.min(1, timeMs / HEART_TIME.drawn)),
    fill: interpolate(
      timeMs,
      [HEART_TIME.drawn - 70, HEART_TIME.drawn + 60],
      [0, 1],
      Extrapolation.CLAMP,
    ),
    winding: interpolate(
      timeMs,
      [HEART_TIME.drawn - 20, HEART_TIME.filled],
      [0, 1],
      Extrapolation.CLAMP,
    ),
    opacity: interpolate(timeMs, fadeOut, [1, 0], Extrapolation.CLAMP),
  };
}

/** 날아가는 하트를 뒤따르는 실의 점들. 날지 않을 때는 비어 있다 */
export function getHeartTail({ road }: HeartFlight, timeMs: number): HeartPoint[] {
  'worklet';
  const progress = getRoadProgress(timeMs);
  if (road == null || progress <= TAIL.hiddenEdge || 1 - TAIL.hiddenEdge <= progress) {
    return [];
  }
  const tailStart = Math.max(0, progress - TAIL.length);

  return Array.from({ length: TAIL.steps + 1 }, (_, step) => {
    const along = step / TAIL.steps;
    const at = tailStart + (progress - tailStart) * along;
    const { x, y } = getRoadPoint(road, at);
    // 하트에 가까울수록 곧아져 감겨 들어가는 것처럼 보인다
    return { x, y: y + Math.sin(at * TAIL.waves) * TAIL.waveHeight * (1 - along) };
  });
}
