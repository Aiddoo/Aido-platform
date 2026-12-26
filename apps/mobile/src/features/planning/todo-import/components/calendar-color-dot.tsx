import { Box } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';

interface CalendarColorDotProps extends Omit<ComponentProps<typeof Box>, 'children'> {
  /** 기기 캘린더 앱의 색. 모르면 null이다 */
  color: string | null;
}

/** 기기 캘린더의 색 점. 아이두 카테고리는 `CategoryIcon`이라 둘이 헷갈리지 않는다 */
export function CalendarColorDot({ color, className, style, ...props }: CalendarColorDotProps) {
  return (
    <Box
      className={cn('size-3 rounded-full bg-track', className)}
      style={[color != null && { backgroundColor: color }, style]}
      {...props}
    />
  );
}
