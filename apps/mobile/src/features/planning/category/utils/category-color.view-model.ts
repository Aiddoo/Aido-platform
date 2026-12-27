import { fromLinearChannel, parseHexColor, toLinearChannel } from '@src/shared/utils/hex-color';
import { clamp, range } from 'es-toolkit';

/** 색(0~360도)과 진하기(0 연하게 ~ 1 진하게) */
export interface CategoryHueTone {
  hue: number;
  tone: number;
}

export const CATEGORY_HUE_MAX = 360;
/** 진하기가 움직이는 OKLCH 밝기의 폭. 이 안에서는 어떤 색을 골라도 위의 그림이 읽힌다 */
const LIGHTNESS = { pale: 0.86, deep: 0.54 } as const;
const CHROMA = { min: 0.09, max: 0.22, tonePace: 1.5, step: 0.004 } as const;
const GAMUT_TOLERANCE = 0.0005;
const RADIANS_PER_DEGREE = Math.PI / 180;

interface Oklch {
  lightness: number;
  chroma: number;
  hue: number;
}

/** OKLCH를 선형 sRGB로 바꾼다. 화면이 못 내는 색은 0~1을 벗어난다 */
function oklchToLinearRgb({ lightness, chroma, hue }: Oklch): readonly [number, number, number] {
  const a = chroma * Math.cos(hue * RADIANS_PER_DEGREE);
  const b = chroma * Math.sin(hue * RADIANS_PER_DEGREE);
  const long = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;

  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
}

function isDisplayable(linearRgb: readonly number[]): boolean {
  return linearRgb.every((value) => -GAMUT_TOLERANCE <= value && value <= 1 + GAMUT_TOLERANCE);
}

/** 색과 진하기를 대문자 HEX로 바꾼다. 화면이 못 내는 색은 밝기와 색을 지키고 선명함만 줄인다 */
export function getCategoryHexColor({ hue, tone }: CategoryHueTone): string {
  const lightness = LIGHTNESS.pale + (LIGHTNESS.deep - LIGHTNESS.pale) * tone;
  let chroma = CHROMA.min + (CHROMA.max - CHROMA.min) * Math.min(1, tone * CHROMA.tonePace);
  let linearRgb = oklchToLinearRgb({ lightness, chroma, hue });
  while (chroma > 0 && !isDisplayable(linearRgb)) {
    chroma = Math.max(0, chroma - CHROMA.step);
    linearRgb = oklchToLinearRgb({ lightness, chroma, hue });
  }

  const hex = linearRgb
    .map((value) => fromLinearChannel(value).toString(16).padStart(2, '0'))
    .join('');
  return `#${hex.toUpperCase()}`;
}

/** 지금 색에서 두 막대가 시작할 자리. 폭을 벗어난 밝기는 가까운 끝이고, 읽지 못하는 색은 맨 앞이다 */
export function getCategoryHueTone(hexColor: string): CategoryHueTone {
  const channels = parseHexColor(hexColor);
  if (channels == null) {
    return { hue: 0, tone: 0 };
  }

  const [red = 0, green = 0, blue = 0] = channels.map(toLinearChannel);
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const lightness = 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short;
  const a = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short;
  const b = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short;
  const degrees = Math.atan2(b, a) / RADIANS_PER_DEGREE;

  return {
    hue: (degrees + CATEGORY_HUE_MAX) % CATEGORY_HUE_MAX,
    tone: clamp((lightness - LIGHTNESS.pale) / (LIGHTNESS.deep - LIGHTNESS.pale), 0, 1),
  };
}

const HUE_TRACK_STEPS = 12;
const TONE_TRACK_STEPS = 4;

/** 색 막대에 까는 색. 지금 진하기로 본 색들이다 */
export function getHueTrackColors(tone: number): string[] {
  return range(HUE_TRACK_STEPS + 1).map((step) =>
    getCategoryHexColor({ hue: (step / HUE_TRACK_STEPS) * CATEGORY_HUE_MAX, tone }),
  );
}

/** 진하기 막대에 까는 색. 지금 색을 연한 쪽에서 진한 쪽으로 늘어놓는다 */
export function getToneTrackColors(hue: number): string[] {
  return range(TONE_TRACK_STEPS + 1).map((step) =>
    getCategoryHexColor({ hue, tone: step / TONE_TRACK_STEPS }),
  );
}
