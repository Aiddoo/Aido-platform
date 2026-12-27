import { cn } from '@src/shared/utils/cn';
import { Checkbox as HeroCheckbox } from 'heroui-native';
import type { ComponentProps } from 'react';

type CheckboxProps = ComponentProps<typeof HeroCheckbox>;

/** 할 일의 도장처럼 둥근 칸. 고르지 않은 칸은 면을 비우고 테두리만 남긴다. heroui 기본 면은 같은 색 카드·시트 위에서 사라진다 */
export function Checkbox({ isSelected, className, ...props }: CheckboxProps) {
  return (
    <HeroCheckbox
      isSelected={isSelected}
      className={cn(
        'rounded-full border-2 border-outline bg-transparent shadow-none',
        isSelected && 'border-accent',
        className,
      )}
      {...props}
    />
  );
}
