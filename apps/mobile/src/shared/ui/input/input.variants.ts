import { tv } from '@src/shared/utils/tv';

/** 한 줄 칸과 여러 줄 칸이 함께 쓰는 상자. 오류 색이 적는 중 색을 이긴다 */
export const fieldBoxVariants = tv({
  base: 'rounded-field border-(length:--field-border-width) border-field-border bg-field px-4',
  variants: {
    isFocused: { true: 'border-accent' },
    isInvalid: { true: 'border-danger-soft-foreground' },
  },
});
