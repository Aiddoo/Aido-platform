import { clamp } from 'es-toolkit';

import type { AndroidWidgetSize } from '../constants/widget.constants';

/** 크기 종류별 디자인 크기(dp). 런처가 크기를 주지 않으면 이 크기로 그리고, 배율도 이 크기로 잰다 */
const DESIGN_SIZES = {
  small: { width: 160, height: 160 },
  medium: { width: 340, height: 160 },
  large: { width: 340, height: 380 },
} as const satisfies Record<AndroidWidgetSize, { width: number; height: number }>;

/** 카드의 폭÷높이. 칸이 이보다 길면 카드 위아래를 비운다 */
const CARD_ASPECT_RATIOS = {
  small: 1,
  medium: 2.05,
  large: 0.97,
} as const satisfies Record<AndroidWidgetSize, number>;

/** 큰 글자 설정에서 커지는 한도. 이보다 크면 제목이 한 글자도 남지 않는다 */
const MAX_TEXT_SCALE = 1.25;
/** 이보다 큰 글자에서는 줄이 겹치지 않게 줄 수를 줄인다 */
const LARGE_TEXT_SCALE = 1.1;

/** 런처가 준 칸 크기. 일부 런처가 0·NaN을 주면 디자인 크기로 그린다 */
export function getAndroidWidgetSlotSize(
  slot: { width: number; height: number },
  size: AndroidWidgetSize,
) {
  const designSize = DESIGN_SIZES[size];
  const resolve = (value: number, fallback: number) =>
    Number.isFinite(value) && value > 0 ? value : fallback;

  return {
    width: resolve(slot.width, designSize.width),
    height: resolve(slot.height, designSize.height),
  };
}

export function getAndroidWidgetCard(
  slot: { width: number; height: number; fontScale: number },
  size: AndroidWidgetSize,
) {
  const { width, height } = getAndroidWidgetSlotSize(slot, size);
  const designSize = DESIGN_SIZES[size];
  const cardHeight = Math.min(height, width / CARD_ASPECT_RATIOS[size]);
  const scale = Math.min(1, width / designSize.width, cardHeight / designSize.height);
  const textScale = clamp(slot.fontScale, 1, MAX_TEXT_SCALE);

  return {
    width,
    height,
    cardHeight,
    scale,
    textScale,
    isLargeText: LARGE_TEXT_SCALE < textScale,
  };
}
