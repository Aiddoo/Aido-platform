import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { CheckIcon, HStack, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { compact } from 'es-toolkit';
import { PressableFeedback } from 'heroui-native';
import type { ReactNode } from 'react';

interface PickerChoiceProps {
  label: string;
  hint?: string | null;
  icon?: ReactNode;
  /** 값을 비우는 줄처럼 강조할 것이 없으면 골라도 강조색을 쓰지 않는다 */
  tone?: 'accent' | 'neutral';
  isSelected: boolean;
  onPress: () => void;
}

/** 고르기 시트의 한 줄. 누르면 바로 정해진다. `radiogroup` 안에 둔다 */
export function PickerChoice({
  label,
  hint = null,
  icon,
  tone = 'accent',
  isSelected,
  onPress,
}: PickerChoiceProps) {
  const fontScaledSize = useFontScaledSize();
  const isAccent = isSelected && tone === 'accent';

  return (
    <PressableFeedback
      accessibilityRole="radio"
      accessibilityLabel={compact([label, hint]).join(', ')}
      accessibilityState={{ checked: isSelected }}
      onPress={onPress}
      className={cn(
        'min-h-13.5 flex-row items-center gap-2.5 rounded-3xl px-4 py-1',
        isSelected && 'bg-default',
        isAccent && 'bg-accent-soft',
      )}
    >
      {icon}
      {/* 글자가 커지면 덧붙인 말이 아래 줄로 내려간다 */}
      <HStack align="baseline" className="flex-1 flex-wrap gap-x-2">
        <Text
          size="b1"
          weight={isSelected ? 'bold' : 'semibold'}
          color={isAccent ? 'accent' : 'default'}
        >
          {label}
        </Text>
        {hint != null && (
          <Text size="b4" color={isAccent ? 'accent' : 'muted'}>
            {hint}
          </Text>
        )}
      </HStack>
      {isSelected && (
        <CheckIcon
          width={fontScaledSize(20)}
          height={fontScaledSize(20)}
          colorClassName={cn('text-accent', isAccent && 'text-accent-soft-foreground')}
        />
      )}
    </PressableFeedback>
  );
}
