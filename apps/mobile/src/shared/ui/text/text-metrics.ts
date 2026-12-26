import type { FontScale } from '@src/shared/preferences/font-scale.preference';
import { clamp } from 'es-toolkit';

/** `medium`의 글자 크기·줄 높이(px). global.css의 `--text-*`와 같은지 global-css-contract 테스트가 본다 */
export const TEXT_METRICS = {
  display: { fontSize: 96, lineHeight: 104 },
  h1: { fontSize: 32, lineHeight: 42 },
  t2: { fontSize: 24, lineHeight: 33 },
  t3: { fontSize: 20, lineHeight: 28 },
  b1: { fontSize: 17, lineHeight: 24 },
  b2: { fontSize: 16, lineHeight: 23 },
  b3: { fontSize: 15, lineHeight: 21 },
  b4: { fontSize: 14, lineHeight: 20 },
  e1: { fontSize: 13, lineHeight: 18 },
  e2: { fontSize: 12, lineHeight: 17 },
} as const;

export type TextSize = keyof typeof TEXT_METRICS;

// display·h1은 이미 커서 설정과 무관하게 둔다
const SCALE_STEPS = {
  xsmall: {
    display: 'display',
    h1: 'h1',
    t2: 't3',
    t3: 'b1',
    b1: 'b3',
    b2: 'b4',
    b3: 'b4',
    b4: 'e1',
    e1: 'e2',
    e2: 'e2',
  },
  small: {
    display: 'display',
    h1: 'h1',
    t2: 't3',
    t3: 'b1',
    b1: 'b2',
    b2: 'b3',
    b3: 'b3',
    b4: 'b4',
    e1: 'e1',
    e2: 'e2',
  },
  large: {
    display: 'display',
    h1: 'h1',
    t2: 't2',
    t3: 't2',
    b1: 't3',
    b2: 'b1',
    b3: 'b2',
    b4: 'b3',
    e1: 'b4',
    e2: 'e1',
  },
  xlarge: {
    display: 'display',
    h1: 'h1',
    t2: 't2',
    t3: 't2',
    b1: 't3',
    b2: 't3',
    b3: 'b1',
    b4: 'b2',
    e1: 'b3',
    e2: 'b4',
  },
} as const satisfies Record<Exclude<FontScale, 'medium'>, Record<TextSize, TextSize>>;

/** 글자 크기 설정이 적용된 실제 크기와 줄 높이. 글자에 맞춰 칸을 잴 때만 쓴다. `Text`는 변수로 저절로 바뀐다 */
export function getTextMetrics(size: TextSize, fontScale: FontScale) {
  return TEXT_METRICS[fontScale === 'medium' ? size : SCALE_STEPS[fontScale][size]];
}

/** 첫 줄이 줄 높이의 가운데에 오게 하는 위 여백. 글자가 커지면 줄어든다 */
export function getFirstLineInset(rowHeight: number, lineHeight: number): number {
  return clamp((rowHeight - lineHeight) / 2, 0, rowHeight / 2);
}

/** 글자 크기 설정이 바꾸는 `--text-*` 값. `medium`은 global.css 그대로라 비어 있다 */
export function getTextVariables(fontScale: FontScale): Record<string, number> {
  const variables: Record<string, number> = {};
  if (fontScale === 'medium') {
    return variables;
  }
  for (const [size, step] of Object.entries(SCALE_STEPS[fontScale])) {
    variables[`--text-${size}`] = TEXT_METRICS[step].fontSize;
    variables[`--text-${size}--line-height`] = TEXT_METRICS[step].lineHeight;
  }
  return variables;
}
