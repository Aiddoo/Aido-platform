import { tv } from '@src/shared/utils/tv';

import type { TextSize } from './text-metrics';

export const TEXT_SIZE_CLASSES = {
  display: 'text-display',
  h1: 'text-h1',
  t2: 'text-t2',
  t3: 'text-t3',
  b1: 'text-b1',
  b2: 'text-b2',
  b3: 'text-b3',
  b4: 'text-b4',
  e1: 'text-e1',
  e2: 'text-e2',
} as const satisfies Record<TextSize, string>;

/** 줄 간격을 건드리지 않아 보통 크기의 입력칸 모양이 그대로다. `global.css`에서 `text-*`보다 뒤에 있어 함께 쓰면 글자 크기는 이쪽을 따른다 */
export const INPUT_FONT_SIZE_CLASSES = {
  display: 'text-input-display',
  h1: 'text-input-h1',
  t2: 'text-input-t2',
  t3: 'text-input-t3',
  b1: 'text-input-b1',
  b2: 'text-input-b2',
  b3: 'text-input-b3',
  b4: 'text-input-b4',
  e1: 'text-input-e1',
  e2: 'text-input-e2',
} as const satisfies Record<TextSize, string>;

export const textVariants = tv({
  variants: {
    size: TEXT_SIZE_CLASSES,
    weight: {
      normal: 'font-normal',
      medium: 'font-medium',
      semibold: 'font-semibold',
      bold: 'font-bold',
    },
    color: {
      default: 'text-foreground',
      muted: 'text-muted',
      accent: 'text-accent-soft-foreground',
      danger: 'text-danger-soft-foreground',
      info: 'text-info',
      onAccent: 'text-accent-foreground',
      onSky: 'text-on-sky',
    },
    // RN은 left·right를 글 방향에 맞춰 시작·끝으로 읽는다
    align: { start: 'text-left', center: 'text-center', end: 'text-right' },
    strikethrough: { true: 'line-through' },
    underline: { true: 'underline' },
  },
  defaultVariants: { size: 'b3', weight: 'medium', color: 'default' },
});
