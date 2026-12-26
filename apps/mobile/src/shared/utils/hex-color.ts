import { clamp } from 'es-toolkit';

const HEX_COLOR = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/iu;
const CHANNEL_MAX = 255;

/** `#rrggbb`의 빨강·초록·파랑(0~255). 모양이 다르면 null이다 */
export function parseHexColor(color: string): readonly number[] | null {
  const channels = HEX_COLOR.exec(color)?.slice(1);
  return channels == null ? null : channels.map((channel) => Number.parseInt(channel, 16));
}

/** 0~255를 밝기 계산에 쓰는 선형 값(0~1)으로 바꾼다 */
export function toLinearChannel(channel: number): number {
  const ratio = channel / CHANNEL_MAX;
  return ratio <= 0.03928 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
}

/** 선형 값을 0~255로 되돌린다. 화면이 못 내는 값은 가까운 끝이다 */
export function fromLinearChannel(value: number): number {
  const ratio = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  return Math.round(clamp(ratio, 0, 1) * CHANNEL_MAX);
}
