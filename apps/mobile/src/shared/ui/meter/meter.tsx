import { tv } from '@src/shared/utils/tv';
import { clamp } from 'es-toolkit';
import type { ComponentProps } from 'react';
import type { VariantProps } from 'tailwind-variants';

import { Box } from '../box/box';

const meter = tv({
  slots: { track: 'overflow-hidden rounded-full', indicator: 'h-full rounded-full bg-accent' },
  variants: {
    size: {
      sm: { track: 'h-1' },
      md: { track: 'h-2' },
    },
    tone: {
      surface: { track: 'bg-track' },
      onSky: { track: 'bg-on-sky/20' },
    },
  },
  defaultVariants: { size: 'sm', tone: 'surface' },
});

interface MeterProps
  extends Omit<ComponentProps<typeof Box>, 'children'>, VariantProps<typeof meter> {
  value: number;
  maximum: number;
  /** 채운 부분의 색. 카테고리 색처럼 값이 정해져 올 때만 준다 */
  color?: string;
}

/** 넘친 값은 가득, 최댓값이 0이면 빈 막대다. 폭은 부모가 정한다 */
export function Meter({ value, maximum, color, size, tone, className, ...props }: MeterProps) {
  const ratio = maximum > 0 ? clamp(value / maximum, 0, 1) : 0;
  const styles = meter({ size, tone });

  return (
    <Box
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: maximum, now: clamp(value, 0, maximum) }}
      {...props}
      className={styles.track({ className })}
    >
      <Box
        className={styles.indicator()}
        style={[{ width: `${ratio * 100}%` }, color != null && { backgroundColor: color }]}
      />
    </Box>
  );
}
