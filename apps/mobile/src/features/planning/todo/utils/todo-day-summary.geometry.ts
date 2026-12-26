import { clamp } from 'es-toolkit';
import type { ReservedRegion } from 'react-native-reserved-regions';

/** 네이티브 헤더 아래로 더 내려오는 자리. 실은 물결 위에 놓이고 물결은 아래 내용에 닿지 않는다 */
const BELOW_HEADER = { yarn: 13, wave: 31, bottom: 45 } as const;

const WAVE = { width: 34, depth: 13 } as const;
/** 지나가는 큰 물결. 자리와 폭은 화면 폭에 대한 비율이고, 양끝에서는 화면 밖에 있다 */
const SWELL = { start: -0.2, end: 1.2, width: 0.12, growth: 1.1 } as const;

export const YARN_BALL_RADIUS = 11;
/** 실뭉치는 하나도 안 감았을 때와 다 감았을 때 크기가 다르다 */
const BALL_SCALE = { empty: 0.8, full: 1.1 } as const;
const START_PADDING = 16;
const BALL_START_X = 32;
const BALL_END_INSET = 34;
/** 용수철이 넘친 만큼 끝을 살짝 지나간다 */
const MAX_WOUND_RATE = 1.03;

/** 풀린 실은 화면 오른쪽 밖에서 끝난다 */
const LOOSE_OVERHANG = 8;
const LOOSE_TAIL = 30;
/** 고리 하나가 남은 할 일 하나다. 이보다 많으면 고리가 뭉개져 더 그리지 않는다 */
const MAX_LOOPS = 12;
/** 용수철이 0에 가까워지며 남기는 부스러기 고리는 그리지 않는다 */
const MIN_LOOP = 0.02;
const LOOP = {
  minRadius: 3.2,
  maxRadius: 7,
  radiusToGap: 0.24,
  /** 고리 사이에서 고리가 놓이는 자리 */
  position: 0.55,
  heightRatio: 1.06,
  /** 고리를 도는 동안 앞으로 나아가는 만큼 */
  advance: 0.7,
  points: 18,
  maxGrowth: 1.15,
} as const;
const SLACK = { step: 9, wavelength: 13, sway: 2.2, settle: 14, minSway: 0.05 } as const;

/** 가장 짧은 문장과 두 도구가 기온과 함께 들어가는 화면 폭(글자 크기 보통). 친구의 하루는 이름 네 글자가 더 든다 */
const MIN_WIDTH_WITH_TEMPERATURE = { mine: 345, friend: 420 } as const;

/** 오른쪽 날씨·검색·알림이 차지하는 폭. 문장은 여기까지만 쓴다. 친구의 하루에는 검색이 없다 */
const TOOLS_WIDTH = { withTemperature: 184, withoutTemperature: 164, search: 44 } as const;
/** 친구의 이름 세 글자와 두 자리 수가 그대로 들어가는 폭. 이보다 좁으면 문장을 통째로 줄인다 */
const FRIEND_SENTENCE_WIDTH = 240;
const MIN_FRIEND_SENTENCE_SCALE = 0.75;

/** 두 자리까지는 가장 크게 보이고, 자릿수가 늘면 문장이 한 줄에 남게 줄인다 */
const COUNT_FONT_SIZE = { default: 35, threeDigits: 32, capped: 28 } as const;

interface DaySummaryPoint {
  x: number;
  y: number;
}

interface HeaderRoom {
  width: number;
  fontScaleRatio: number;
  /** 친구의 하루면 이름이 더 길고 검색이 없다 */
  isFriend: boolean;
}

interface WaveCurve {
  control: DaySummaryPoint;
  end: DaySummaryPoint;
}

export function getDaySummaryLayout(headerHeight: number) {
  return {
    yarnY: headerHeight + BELOW_HEADER.yarn,
    waveY: headerHeight + BELOW_HEADER.wave,
    /** 가장 크게 치는 물결의 골보다 위. 여기까지는 늘 주황이다 */
    groundHeight: headerHeight + BELOW_HEADER.wave - WAVE.depth * (1 + SWELL.growth),
    height: headerHeight + BELOW_HEADER.bottom,
  };
}

/** 좁은 화면과 큰 글자에서는 남은 수가 잘리지 않게 기온을 먼저 뺀다 */
export function hasRoomForTemperature({ width, fontScaleRatio, isFriend }: HeaderRoom): boolean {
  const minWidth = isFriend ? MIN_WIDTH_WITH_TEMPERATURE.friend : MIN_WIDTH_WITH_TEMPERATURE.mine;
  return minWidth * fontScaleRatio <= width;
}

function getToolsWidth(room: HeaderRoom): number {
  const toolsWidth = hasRoomForTemperature(room)
    ? TOOLS_WIDTH.withTemperature
    : TOOLS_WIDTH.withoutTemperature;
  return room.isFriend ? toolsWidth - TOOLS_WIDTH.search : toolsWidth;
}

interface SentenceArea extends HeaderRoom {
  headerHeight: number;
  insets: { top: number; left: number; right: number };
  reservedRegions: readonly ReservedRegion[];
}

/**
 * 헤더 한 줄에서 문장이 놓이는 자리. 펼친 iPhone Duo를 세로로 들면 시계가 헤더와 한 줄에 오고, iOS는 그 줄을 통째로
 * 안전 영역 위쪽으로 알린다. 이때는 헤더 높이를 다 쓰고 iOS가 가려진다고 알린 시계만 옆으로 비킨다
 */
export function getSentenceBox({ headerHeight, insets, reservedRegions, ...room }: SentenceArea) {
  const top = insets.top < headerHeight ? insets.top : 0;
  const occludedEdges = reservedRegions
    .filter(({ kind, frame }) => kind === 'occlusion' && room.width / 2 < frame.x)
    .filter(({ frame }) => frame.y < headerHeight && top < frame.y + frame.height)
    .map(({ frame }) => frame.x);
  const toolsEnd = Math.min(room.width - insets.right, ...occludedEdges);
  const left = insets.left + START_PADDING;

  return {
    top,
    height: headerHeight - top,
    left,
    width: toolsEnd - getToolsWidth(room) - left,
  };
}

/** 이름이 한 글자만 남지 않게, 자리가 모자란 만큼 이름과 수를 같은 비율로 줄인다 */
export function getFriendSentenceScale({
  sentenceWidth,
  scale,
}: {
  /** 문장이 쓸 수 있는 폭 */
  sentenceWidth: number;
  /** 글자 크기 설정이 정한 배율 */
  scale: number;
}): number {
  return clamp(sentenceWidth / FRIEND_SENTENCE_WIDTH, MIN_FRIEND_SENTENCE_SCALE, scale);
}

export function getCountFontSize(shownCount: string): number {
  if (shownCount.length <= 2) {
    return COUNT_FONT_SIZE.default;
  }
  return shownCount.length === 3 ? COUNT_FONT_SIZE.threeDigits : COUNT_FONT_SIZE.capped;
}

/** 왼쪽 끝 (0, 0)에서 이어지는 물결. `passage`가 0에서 1로 가는 동안 큰 물결 하나가 왼쪽에서 오른쪽으로 지나간다 */
export function getWaveCurves(width: number, passage: number): WaveCurve[] {
  'worklet';
  const count = Math.max(1, Math.round(width / WAVE.width));
  const step = width / count;
  const swellCenter = SWELL.start + (SWELL.end - SWELL.start) * passage;
  const curves: WaveCurve[] = [];
  for (let index = 0; index < count; index += 1) {
    const distance = ((index + 0.5) / count - swellCenter) / SWELL.width;
    const depth = WAVE.depth * (1 + SWELL.growth * Math.exp(-distance * distance));
    curves.push({
      control: { x: (index + 0.5) * step, y: index % 2 === 0 ? depth : -depth },
      end: { x: (index + 1) * step, y: 0 },
    });
  }
  return curves;
}

/** `woundRate`는 실뭉치에 감긴 비율이다. 0이면 왼쪽 끝, 1이면 오른쪽 끝에 있다 */
export function getYarnBall(width: number, woundRate: number) {
  'worklet';
  const x =
    BALL_START_X +
    (width - BALL_START_X - BALL_END_INSET) * Math.max(0, Math.min(MAX_WOUND_RATE, woundRate));
  const scale =
    BALL_SCALE.empty + (BALL_SCALE.full - BALL_SCALE.empty) * Math.max(0, Math.min(1, woundRate));

  // 미끄러지지 않고 구른 만큼 돈다
  return { x, scale, radians: x / YARN_BALL_RADIUS };
}

// worklet은 선언하는 자리에서 부를 함수를 잡아 둔다. 아래에 있으면 UI 스레드에서 없는 함수라 부르는 쪽보다 먼저 둔다
/** 다음 자리까지 느슨하게 처진 실. 닿는 곳에서는 잔잔해져 이음매가 꺾이지 않는다 */
function addSlack(points: DaySummaryPoint[], untilX: number): void {
  'worklet';
  const startX = points.at(-1)?.x ?? untilX;
  if (untilX <= startX) {
    return;
  }
  const steps = Math.max(1, Math.round((untilX - startX) / SLACK.step));
  for (let index = 1; index <= steps; index += 1) {
    const x = startX + ((untilX - startX) * index) / steps;
    const sway = Math.min(1, (untilX - x) / SLACK.settle + SLACK.minSway);
    points.push({ x, y: Math.sin(x / SLACK.wavelength) * SLACK.sway * sway });
  }
}

function addLoop(points: DaySummaryPoint[], { x, radius }: { x: number; radius: number }): void {
  'worklet';
  const reachedX = points.at(-1)?.x ?? x;
  // 공에 바짝 붙은 고리는 그릴 자리가 없다
  if (x - radius < reachedX) {
    return;
  }
  addSlack(points, x);
  const height = radius * LOOP.heightRatio;
  for (let index = 1; index <= LOOP.points; index += 1) {
    const turn = index / LOOP.points;
    const angle = turn * Math.PI * 2;
    points.push({
      x: x + radius * Math.sin(angle) + radius * LOOP.advance * turn,
      y: height * (Math.cos(angle) - 1),
    });
  }
}

/** 실뭉치에서 오른쪽으로 풀려 있는 실. 남은 할 일마다 고리가 하나이고, 남은 것이 없으면 점도 없다 */
export function getLooseYarn({
  startX,
  width,
  loopCount,
}: {
  startX: number;
  width: number;
  /** 움직이는 동안은 소수다. 마지막 고리가 그만큼만 자란다 */
  loopCount: number;
}): DaySummaryPoint[] {
  'worklet';
  const loops = Math.min(MAX_LOOPS, loopCount);
  if (loops <= MIN_LOOP) {
    return [];
  }
  const endX = width + LOOSE_OVERHANG;
  const gap = (endX - LOOSE_TAIL - startX) / Math.max(1, loops);
  const radius = Math.max(LOOP.minRadius, Math.min(LOOP.maxRadius, gap * LOOP.radiusToGap));
  const points: DaySummaryPoint[] = [{ x: startX, y: 0 }];
  for (let index = 0; index < Math.ceil(loops - MIN_LOOP); index += 1) {
    const growth = Math.max(0, Math.min(LOOP.maxGrowth, loops - index));
    addLoop(points, { x: startX + gap * (index + LOOP.position), radius: radius * growth });
  }
  addSlack(points, endX);
  return points;
}
