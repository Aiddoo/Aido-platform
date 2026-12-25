import { range, sumBy, take } from 'es-toolkit';
import { mix } from 'react-native-skia';
import { match } from 'ts-pattern';

import type { CompletionMark, CompletionStrand } from './calendar-completion-mark.view-model';

// 보통 크기(scale 1)의 치수. 표시의 가운데가 (0, 0)이다
const MARK_WIDTH = 30;
const BALL_RADIUS = 10.4;
const STRAND_WIDTH = 2.3;

/** 섞인 날의 공. 끝낸 만큼 `least`에서 `most`로 커진다 */
const PARTIAL_BALL_RATIO = { least: 0.6, most: 0.84 } as const;
/** 풀린 실이 공 가운데에서 이만큼 떨어진 곳에서 시작해 공에 이어져 보인다 */
const LOOSE_START_RATIO = 0.72;

/** 풀린 실의 고리 */
const LOOP = {
  spacing: 7.4,
  maxRadius: 3.1,
  radiusToHeight: 0.66,
  /** 첫 고리가 시작하는 자리 */
  startDegrees: 162,
  /** 끝으로 갈수록 이 비율까지 낮아진다 */
  endHeightRatio: 0.88,
  pointsPerTurn: 22,
} as const;
const LOOSE_HEIGHT_RATIO = { untouched: 0.5, partial: 0.42 } as const;

/** 공의 색띠를 기울인 각도 */
export const BALL_TILT_DEGREES = -35.5;

/** 공 위의 실 결. 위치·휨·반폭은 공 반지름에 대한 비율이다 */
interface GrooveShape {
  offsets: readonly number[];
  bend: number;
  halfWidth: number;
}
const BALL_GROOVES: GrooveShape = { offsets: [-0.42, 0, 0.42], bend: 0.34, halfWidth: 0.82 };
const GROOVE_END_LIFT = 0.14;
/** 실 결이 공의 테두리에 닿지 않게 줄인 비율 */
const GROOVE_RADIUS_RATIO = 0.94;
export const GROOVE_TILT_DEGREES = -35;
const GROOVE_WIDTH = { min: 1, ratio: 0.13 } as const;

export interface MarkPoint {
  x: number;
  y: number;
}

export interface MarkCurve {
  start: MarkPoint;
  control: MarkPoint;
  end: MarkPoint;
}

interface LooseStrand {
  /** 카테고리 색. 나머지를 묶은 가닥은 null이다 */
  color: string | null;
  points: readonly MarkPoint[];
}

/** 전체를 1로 본 한 가닥의 몫 */
interface StrandPortion {
  color: string | null;
  start: number;
  end: number;
}

interface MarkBall {
  x: number;
  radius: number;
  /** `BALL_TILT_DEGREES`만큼 기울인 공의 왼쪽 끝부터 나눈 색띠 */
  portions: readonly StrandPortion[];
  /** 공의 가운데가 (0, 0)이고 `GROOVE_TILT_DEGREES`만큼 기울여 그린다 */
  grooves: readonly MarkCurve[];
  grooveWidth: number;
}

export interface CompletionMarkShape {
  /** 남은 일. 이어진 한 가닥을 카테고리 몫만큼 나눈다 */
  looseStrands: readonly LooseStrand[];
  strandWidth: number;
  /** 끝낸 일. 하나도 끝내지 않은 날은 없다 */
  ball: MarkBall | null;
}

const FULL_TURN_DEGREES = 360;

export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** 수를 0~1 구간으로 이어 놓는다. 수가 0인 가닥은 빠진다 */
function toPortions(
  strands: readonly CompletionStrand[],
  getCount: (strand: CompletionStrand) => number,
): StrandPortion[] {
  const counted = strands.filter((strand) => 0 < getCount(strand));
  const total = sumBy(counted, getCount);

  return counted.map((strand, index) => {
    const before = sumBy(take(counted, index), getCount);
    return {
      color: strand.color,
      start: before / total,
      end: (before + getCount(strand)) / total,
    };
  });
}

/** 실 결의 곡선. 공의 가운데가 (0, 0)이다 */
export function getBallGrooves(ballRadius: number, shape: GrooveShape): MarkCurve[] {
  const radius = ballRadius * GROOVE_RADIUS_RATIO;
  const halfWidth = radius * shape.halfWidth;

  return shape.offsets.map((offset) => {
    const endY = radius * (offset - GROOVE_END_LIFT);
    return {
      start: { x: -halfWidth, y: endY },
      control: { x: 0, y: radius * (offset + shape.bend) },
      end: { x: halfWidth, y: endY },
    };
  });
}

function getBall(
  strands: readonly CompletionStrand[],
  { radius, x }: Pick<MarkBall, 'radius' | 'x'>,
): MarkBall {
  return {
    x,
    radius,
    portions: toPortions(strands, (strand) => strand.completedTodos),
    grooves: getBallGrooves(radius, BALL_GROOVES),
    grooveWidth: Math.max(GROOVE_WIDTH.min, radius * GROOVE_WIDTH.ratio),
  };
}

interface LooseLine {
  startX: number;
  endX: number;
  height: number;
}

function getLooseStrands(
  strands: readonly CompletionStrand[],
  { startX, endX, height }: LooseLine,
): LooseStrand[] {
  const turns = Math.max(1, Math.round((endX - startX) / LOOP.spacing));
  const loopRadius = Math.min(LOOP.maxRadius, height * LOOP.radiusToHeight);
  const getPoint = (progress: number): MarkPoint => {
    const radians = toRadians(LOOP.startDegrees + progress * turns * FULL_TURN_DEGREES);
    const loopCenterX = mix(progress, startX + loopRadius, endX - loopRadius);
    return {
      x: loopCenterX + Math.cos(radians) * loopRadius,
      y: -Math.sin(radians) * height * mix(progress, 1, LOOP.endHeightRatio),
    };
  };

  return toPortions(strands, (strand) => strand.totalTodos - strand.completedTodos).map(
    ({ color, start, end }) => {
      const steps = Math.ceil((end - start) * turns * LOOP.pointsPerTurn) + 2;
      return {
        color,
        points: range(steps + 1).map((step) => getPoint(mix(step / steps, start, end))),
      };
    },
  );
}

interface MarkSize {
  ballRadius: number;
  halfWidth: number;
}

/** 다 끝낸 날. 가운데에 놓인 공이다 */
function getWoundShape(strands: readonly CompletionStrand[], { ballRadius }: MarkSize) {
  return { looseStrands: [], ball: getBall(strands, { radius: ballRadius, x: 0 }) };
}

/** 하나도 끝내지 않은 날. 풀린 실이 폭을 다 쓴다 */
function getLooseShape(strands: readonly CompletionStrand[], { ballRadius, halfWidth }: MarkSize) {
  const looseLine = {
    startX: -halfWidth,
    endX: halfWidth,
    height: ballRadius * LOOSE_HEIGHT_RATIO.untouched,
  };
  return { looseStrands: getLooseStrands(strands, looseLine), ball: null };
}

/** 섞인 날. 왼쪽의 작은 공에 남은 실이 이어진다 */
function getPartlyWoundShape(
  strands: readonly CompletionStrand[],
  { ballRadius, halfWidth }: MarkSize,
) {
  const completedRatio =
    sumBy(strands, (strand) => strand.completedTodos) /
    sumBy(strands, (strand) => strand.totalTodos);
  const radius =
    ballRadius * mix(completedRatio, PARTIAL_BALL_RATIO.least, PARTIAL_BALL_RATIO.most);
  const x = -halfWidth + radius;
  const looseLine = {
    startX: x + radius * LOOSE_START_RATIO,
    endX: halfWidth,
    height: ballRadius * LOOSE_HEIGHT_RATIO.partial,
  };
  return {
    looseStrands: getLooseStrands(strands, looseLine),
    ball: getBall(strands, { radius, x }),
  };
}

/** 하루 표시의 좌표 */
export function getCompletionMarkShape(
  { strands, status }: CompletionMark,
  scale: number,
): CompletionMarkShape {
  const size = { ballRadius: BALL_RADIUS * scale, halfWidth: (MARK_WIDTH * scale) / 2 };
  const shape = match(status)
    .with('complete', () => getWoundShape(strands, size))
    .with('untouched', () => getLooseShape(strands, size))
    .with('partial', () => getPartlyWoundShape(strands, size))
    .exhaustive();

  return { ...shape, strandWidth: STRAND_WIDTH * scale };
}
