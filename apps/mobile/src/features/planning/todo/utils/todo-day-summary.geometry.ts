import { clamp } from 'es-toolkit';
import type { ReservedRegion } from 'react-native-reserved-regions';

/** 네이티브 헤더 아래로 더 내려오는 자리. 실은 헤더 버튼에 닿지 않게 물결 바로 위에 놓이고 물결은 아래 내용에 닿지 않는다 */
const BELOW_HEADER = { yarn: 4, wave: 14, bottom: 22 } as const;

/** 버튼이 모두 옆 레일로 가면 네이티브 헤더는 비어 문장보다 낮아진다. 이때 문장이 쓰는 높이다. 머리가 레일의 시계보다 위에서 끝난다 */
export const SIDE_RAIL_HEADER_HEIGHT = 58;

/** iOS가 헤더 버튼을 놓는 줄. 헤더가 이보다 높으면 남는 높이는 버튼 아래에 둔다 */
const IOS_BUTTON_ROW = { height: 44, bottomGap: 10 } as const;

const WAVE = { width: 30, depth: 6 } as const;
/** 지나가는 큰 물결. 자리와 폭은 화면 폭에 대한 비율이고, 양끝에서는 화면 밖에 있다 */
const SWELL = { start: -0.2, end: 1.2, width: 0.12, growth: 0.6 } as const;

export const YARN_BALL_RADIUS = 11;
/** 실뭉치는 하나도 안 감았을 때와 다 감았을 때 크기가 다르다 */
const BALL_SCALE = { empty: 0.6, full: 0.74 } as const;
const START_PADDING = 16;
const BALL_START_X = 32;
const BALL_END_INSET = 34;
/** 용수철이 넘친 만큼 끝을 살짝 지나간다 */
const MAX_WOUND_RATE = 1.03;

/** 풀린 실은 화면 오른쪽 밖에서 끝난다 */
const LOOSE_OVERHANG = 8;
/** 물결을 따라가는 실이 꺾여 보이지 않는 점 간격 */
const LOOSE_STEP = 5;
/** 용수철이 0에 가까워지며 남기는 부스러기 실은 그리지 않는다 */
const MIN_LOOSE_RATE = 0.02;

/** 가장 짧은 문장과 두 도구가 기온과 함께 들어가는 화면 폭(글자 크기 보통). 친구의 하루는 이름 네 글자가 더 든다 */
const MIN_WIDTH_WITH_TEMPERATURE = { mine: 345, friend: 420 } as const;

/** 오른쪽 날씨·검색·알림이 차지하는 폭. 문장은 여기까지만 쓴다. 친구의 하루에는 검색이 없다 */
const TOOLS_WIDTH = { withTemperature: 184, withoutTemperature: 164, search: 44 } as const;
/** 친구의 이름 세 글자와 두 자리 수가 그대로 들어가는 폭. 이보다 좁으면 문장을 통째로 줄인다 */
const FRIEND_SENTENCE_WIDTH = 220;
const MIN_FRIEND_SENTENCE_SCALE = 0.75;

/** 옆의 말보다 한 단계만 크다. 자릿수가 늘면 문장이 한 줄에 남게 줄인다 */
const COUNT_FONT_SIZE = { default: 28, threeDigits: 26, capped: 24 } as const;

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

function getButtonRow({
  headerHeight,
  topInset,
  isHeaderInSideRail,
}: {
  headerHeight: number;
  topInset: number;
  isHeaderInSideRail: boolean;
}) {
  if (isHeaderInSideRail) {
    return { top: 0, height: headerHeight };
  }
  if (process.env.EXPO_OS !== 'ios') {
    return { top: topInset, height: headerHeight - topInset };
  }
  const { height, bottomGap } = IOS_BUTTON_ROW;
  return { top: topInset < headerHeight ? topInset : headerHeight - height - bottomGap, height };
}

interface SentenceArea extends HeaderRoom {
  headerHeight: number;
  insets: { top: number; left: number; right: number };
  reservedRegions: readonly ReservedRegion[];
  /** 날씨·검색·알림이 문장 옆이 아니라 옆 레일에 있는지 */
  isHeaderInSideRail: boolean;
}

/**
 * 헤더 버튼과 한 줄에서 문장이 놓이는 자리. 펼친 iPhone Duo를 세로로 들면 시계가 헤더와 한 줄에 오고, iOS는 그 줄을
 * 통째로 안전 영역 위쪽으로 알린다. 이때는 헤더 아래에서 버튼 줄을 찾고 iOS가 가려진다고 알린 시계만 옆으로 비킨다
 */
export function getSentenceBox({
  headerHeight,
  insets,
  reservedRegions,
  isHeaderInSideRail,
  ...room
}: SentenceArea) {
  const row = getButtonRow({ headerHeight, topInset: insets.top, isHeaderInSideRail });
  const occludedEdges = reservedRegions
    .filter(({ kind, frame }) => kind === 'occlusion' && room.width / 2 < frame.x)
    .filter(({ frame }) => frame.y < headerHeight && row.top < frame.y + frame.height)
    .map(({ frame }) => frame.x);
  const toolsEnd = Math.min(room.width - insets.right, ...occludedEdges);
  const left = insets.left + START_PADDING;

  return {
    ...row,
    left,
    width: toolsEnd - (isHeaderInSideRail ? START_PADDING : getToolsWidth(room)) - left,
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

// worklet은 선언하는 자리에서 부를 함수를 잡아 둔다. 아래에 있으면 UI 스레드에서 없는 함수라 부르는 쪽보다 먼저 둔다
function getWaveCount(width: number): number {
  'worklet';
  return Math.max(1, Math.round(width / WAVE.width));
}

/** 물결 한 칸의 깊이. 마루는 음수, 골은 양수다 */
function getWaveDepth({
  index,
  count,
  passage,
}: {
  index: number;
  count: number;
  passage: number;
}): number {
  'worklet';
  const swellCenter = SWELL.start + (SWELL.end - SWELL.start) * passage;
  const distance = ((index + 0.5) / count - swellCenter) / SWELL.width;
  const depth = WAVE.depth * (1 + SWELL.growth * Math.exp(-distance * distance));
  return index % 2 === 0 ? depth : -depth;
}

/** 왼쪽 끝 (0, 0)에서 이어지는 물결. `passage`가 0에서 1로 가는 동안 큰 물결 하나가 왼쪽에서 오른쪽으로 지나간다 */
export function getWaveCurves(width: number, passage: number): WaveCurve[] {
  'worklet';
  const count = getWaveCount(width);
  const step = width / count;
  const curves: WaveCurve[] = [];
  for (let index = 0; index < count; index += 1) {
    curves.push({
      control: { x: (index + 0.5) * step, y: getWaveDepth({ index, count, passage }) },
      end: { x: (index + 1) * step, y: 0 },
    });
  }
  return curves;
}

interface WavePlace {
  x: number;
  width: number;
  passage: number;
}

/** `getWaveCurves`가 그린 물결의 `x`에서의 높이. 실과 실뭉치가 물결을 탄다 */
export function getWaveOffset({ x, width, passage }: WavePlace): number {
  'worklet';
  const count = getWaveCount(width);
  const place = (Math.max(0, Math.min(width, x)) / width) * count;
  const index = Math.min(count - 1, Math.floor(place));
  const t = place - index;
  return 2 * t * (1 - t) * getWaveDepth({ index, count, passage });
}

/** `woundRate`는 실뭉치에 감긴 비율이다. 0이면 왼쪽 끝, 1이면 `trackWidth`의 오른쪽 끝에 있다 */
export function getYarnBall(trackWidth: number, woundRate: number) {
  'worklet';
  const x =
    BALL_START_X +
    (trackWidth - BALL_START_X - BALL_END_INSET) * Math.max(0, Math.min(MAX_WOUND_RATE, woundRate));
  const scale =
    BALL_SCALE.empty + (BALL_SCALE.full - BALL_SCALE.empty) * Math.max(0, Math.min(1, woundRate));

  // 미끄러지지 않고 구른 만큼 돈다
  return { x, scale, radians: x / (YARN_BALL_RADIUS * scale) };
}

/** 실뭉치에서 물결을 따라 화면 오른쪽 밖까지 풀려 있는 실. 남은 것이 없으면 점도 없다 */
export function getLooseYarn({
  startX,
  width,
  passage,
  looseRate,
}: {
  startX: number;
  width: number;
  passage: number;
  /** 할 일이 남아 있으면 1, 다 끝내면 0이다. 움직이는 동안은 실 끝이 그만큼 실뭉치로 감겨 온다 */
  looseRate: number;
}): DaySummaryPoint[] {
  'worklet';
  const length = (width + LOOSE_OVERHANG - startX) * Math.min(1, looseRate);
  if (looseRate <= MIN_LOOSE_RATE || length <= 0) {
    return [];
  }
  const steps = Math.ceil(length / LOOSE_STEP);
  const points: DaySummaryPoint[] = [];
  for (let index = 0; index <= steps; index += 1) {
    const x = startX + (length * index) / steps;
    points.push({ x, y: getWaveOffset({ x, width, passage }) });
  }
  return points;
}
