import { sumBy } from 'es-toolkit';

const HEX_COLOR = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/iu;
const CHANNEL_MAX = 255;
/** WCAG 상대 휘도에서 빨강·초록·파랑이 차지하는 몫 */
const LUMINANCE_WEIGHTS = [0.2126, 0.7152, 0.0722] as const;
const WHITE = '#ffffff';
/** 흰 그림이 이보다 흐리게 보이는 바탕에서는 어두운 그림을 쓴다. 노랑·연두·연분홍이 걸린다 */
const MIN_WHITE_CONTRAST = 1.95;
/** 어두운 그림의 밝기. 바탕과 같은 색을 이만큼만 남긴다 */
const DARK_INK_LIGHTNESS = 0.3;

function toChannels(color: string): readonly number[] | null {
  const channels = HEX_COLOR.exec(color)?.slice(1);
  return channels == null ? null : channels.map((channel) => Number.parseInt(channel, 16));
}

function toLinear(channel: number): number {
  const ratio = channel / CHANNEL_MAX;
  return ratio <= 0.03928 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
}

function getContrastWithWhite(channels: readonly number[]): number {
  const luminance = sumBy(
    LUMINANCE_WEIGHTS.map((weight, index) => weight * toLinear(channels[index] ?? 0)),
    (value) => value,
  );
  return 1.05 / (luminance + 0.05);
}

/** 사용자가 고른 색(HEX)을 채운 바탕 위의 그림과 체크 색. 흰색이 묻히는 밝은 색에서는 같은 색의 어두운 톤이다 */
export function getInkColor(backgroundColor: string): string {
  const channels = toChannels(backgroundColor);
  if (channels == null || MIN_WHITE_CONTRAST <= getContrastWithWhite(channels)) {
    return WHITE;
  }

  const darkChannels = channels.map((channel) => Math.round(channel * DARK_INK_LIGHTNESS));
  return `rgb(${darkChannels.join(', ')})`;
}
