import splashYarn from '@src/shared/constants/splash-yarn.json';
import { clamp } from 'es-toolkit';

/** 앉은 고양이 원본(470×580)의 px. 공의 가운데가 기준점이다 */
const CAT_ART = {
  width: 470,
  height: 580,
  yarnDiameter: 250,
  yarnLeftInset: 12,
  yarnTopInset: 485,
} as const;

/** 스플래시의 실타래와 지름이 같아지는 원본의 배율 */
const ART_SCALE = splashYarn.diameter / CAT_ART.yarnDiameter;

/** 아래 값은 모두 고양이를 줄이지 않았을 때(`scale` 1)의 크기다 */
const FLOOR_BELOW_YARN_CENTER = 28;
const CAT_HEIGHT_ABOVE_FLOOR = CAT_ART.yarnTopInset * ART_SCALE + FLOOR_BELOW_YARN_CENTER;
const STRAND_BASE_BELOW_YARN_CENTER = 72 * ART_SCALE;
/** 실 끝이 공 아래로 숨는 길이 */
const STRAND_UNDER_YARN = 10;
const STRAND_WIDTH = 6.5;

const TITLE_GAP = 12;
/** 이보다 작으면 고양이의 얼굴을 알아보기 어렵다. 더 모자라면 화면이 스크롤된다 */
const MIN_CAT_SCALE = 0.45;

/** 실이 그리는 필기체 do의 원본 크기 */
const LETTERS = { width: 112, ascent: 40, descent: 6, maxScale: 1.5 } as const;

const LEAD = { rise: 14, minCurveLength: 100 } as const;

const WAVE = { control: 9, targetLength: 67, minCount: 6 } as const;
/** 물결은 바닥선 위아래로 이만큼 오르내린다 */
const WAVE_AMPLITUDE = WAVE.control / 2;
export const LOGIN_WAVE_HEIGHT = WAVE_AMPLITUDE * 2;

interface LoginHeroSpace {
  /** 시스템 막대까지 포함한 창 전체 */
  width: number;
  height: number;
  topInset: number;
  titleHeight: number;
  /** 버튼과 약관이 차지하는 높이 */
  panelHeight: number;
}

interface Yarn {
  x: number;
  y: number;
  diameter: number;
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface LoginHeroGeometry {
  /** 네이티브 스플래시가 실타래를 그리던 자리 */
  splashYarn: Yarn;
  /** 다 움직인 뒤 실타래가 멈추는 자리 */
  yarn: Yarn;
  cat: Rect;
  strand: { box: Rect; path: string; strokeWidth: number };
  /** 제목이 들어갈 자리의 아래 끝 */
  titleBottom: number;
  /** 버튼이 있는 바탕이 시작하는 높이. 물결은 이 위에 얹힌다 */
  panelTop: number;
}

/**
 * 첫 화면의 자리. 세로가 넉넉하면 실타래는 스플래시에 있던 자리(창 한가운데)에 그대로 있다.
 * 모자라면 버튼을 줄이지 않고 고양이를 줄이며 위로 올린다
 */
export function getLoginHeroGeometry({
  width,
  height,
  topInset,
  titleHeight,
  panelHeight,
}: LoginHeroSpace): LoginHeroGeometry {
  const splash = { x: width / 2, y: height / 2, diameter: splashYarn.diameter };
  const titleSpace = topInset + TITLE_GAP + titleHeight + TITLE_GAP;
  const roomyFloorY = Math.min(
    splash.y + FLOOR_BELOW_YARN_CENTER,
    height - panelHeight - WAVE_AMPLITUDE,
  );
  const scale = clamp((roomyFloorY - titleSpace) / CAT_HEIGHT_ABOVE_FLOOR, MIN_CAT_SCALE, 1);
  const floorY = Math.max(roomyFloorY, titleSpace + CAT_HEIGHT_ABOVE_FLOOR * scale);
  const artScale = ART_SCALE * scale;
  const yarn = {
    x: splash.x,
    y: floorY - FLOOR_BELOW_YARN_CENTER * scale,
    diameter: splash.diameter * scale,
  };

  return {
    splashYarn: splash,
    yarn,
    cat: {
      left: yarn.x - CAT_ART.yarnLeftInset * artScale,
      top: yarn.y - CAT_ART.yarnTopInset * artScale,
      width: CAT_ART.width * artScale,
      height: CAT_ART.height * artScale,
    },
    strand: getStrand(yarn, scale),
    titleBottom: floorY - CAT_HEIGHT_ABOVE_FLOOR * scale,
    panelTop: floorY + WAVE_AMPLITUDE,
  };
}

function getStrand(yarn: Yarn, scale: number): LoginHeroGeometry['strand'] {
  const right = yarn.x - yarn.diameter / 2 + STRAND_UNDER_YARN * scale;
  const letterScale = Math.min(LETTERS.maxScale * scale, right / LETTERS.width);
  const strokeWidth = STRAND_WIDTH * scale;
  const ascent = LETTERS.ascent * letterScale + strokeWidth;

  return {
    box: {
      left: 0,
      top: yarn.y + STRAND_BASE_BELOW_YARN_CENTER * scale - ascent,
      width: right + strokeWidth,
      height: ascent + LETTERS.descent * letterScale + strokeWidth,
    },
    path: toStrandPath(right, ascent, letterScale),
    strokeWidth,
  };
}

/** 화면 왼쪽 끝에서 공까지 이어지는 필기체 do. 넓은 화면에서는 글자를 키우지 않고 앞을 길게 잇는다 */
function toStrandPath(right: number, baseline: number, scale: number) {
  const left = right - LETTERS.width * scale;
  const at = (x: number, y: number) =>
    `${(left + x * scale).toFixed(1)} ${(baseline - y * scale).toFixed(1)}`;

  return [
    ...toLeadPath(left, baseline, at(-16, 0)),
    `C${at(0, -3)} ${at(24, 5)} ${at(39, 18)}`,
    `C${at(32, 26)} ${at(16, 23)} ${at(16, 10)}`,
    `C${at(16, -4)} ${at(36, -5)} ${at(44, 14)}`,
    `C${at(51, 25)} ${at(55, 36)} ${at(46, 37)}`,
    `C${at(37, 38)} ${at(39, 20)} ${at(45, 8)}`,
    `C${at(49, -3)} ${at(59, -2)} ${at(66, 6)}`,
    `C${at(71, 13)} ${at(77, 22)} ${at(84, 20)}`,
    `C${at(72, 23)} ${at(66, 11)} ${at(71, 3)}`,
    `C${at(77, -4)} ${at(92, -1)} ${at(92, 11)}`,
    `C${at(92, 20)} ${at(84, 24)} ${at(81, 18)}`,
    `C${at(84, 10)} ${at(100, 11)} ${at(114, 5)}`,
  ].join('');
}

/** 앞이 길면 물결 위로 조금 띄운다. 바닥을 따라 곧게 그으면 흰 물결과 겹쳐 실이 끊겨 보인다 */
function toLeadPath(left: number, baseline: number, end: string) {
  if (left < LEAD.minCurveLength) {
    return [`M-16 ${baseline.toFixed(1)}`, `L${end}`];
  }
  const y = (baseline - LEAD.rise).toFixed(1);

  return [
    `M-16 ${y}`,
    `C${(left * 0.7).toFixed(1)} ${y} ${(left * 0.8).toFixed(1)} ${baseline.toFixed(1)} ${end}`,
  ];
}

/** 주황과 흰 바탕을 가르는 물결. 아래쪽을 채운다 */
export function getLoginWavePath(width: number) {
  const count = Math.max(WAVE.minCount, Math.round(width / WAVE.targetLength));
  const length = width / count;
  const wave = `q${length / 4} ${-WAVE.control} ${length / 2} 0t${length / 2} 0`;

  return `M0 ${WAVE_AMPLITUDE}${wave.repeat(count)}V${LOGIN_WAVE_HEIGHT}H0Z`;
}
