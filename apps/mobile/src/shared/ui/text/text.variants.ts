import { tv } from '@src/shared/utils/tv';

import type { TextSize } from './text-metrics';

const TEXT_SIZE_CLASSES = {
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
