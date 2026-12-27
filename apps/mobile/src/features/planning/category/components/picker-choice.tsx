import { useHaptics } from '@src/bootstrap/providers/di-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { CheckIcon, HStack, Text, TextSkeleton } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { compact } from 'es-toolkit';
import { PressableFeedback, Spinner } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

interface PickerChoiceProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'accessibilityRole' | 'accessibilityLabel' | 'accessibilityState' | 'onPress'
> {
  label: string;
  hint?: string | null;
  icon?: ReactNode;
  /** 값을 비우는 줄이나 아이콘이 저마다 색을 가진 줄은 골라도 주황 바탕을 겹치지 않는다 */
  tone?: 'accent' | 'neutral';
  isSelected: boolean;
  /** 고른 값을 저장하는 중이다. 체크 자리에 도는 표시를 둔다 */
  isPending?: boolean;
  onPress: () => void;
}

/** 고르기 시트의 한 줄. 누르면 바로 정해진다. `radiogroup` 안에 둔다 */
export function PickerChoice({
  label,
  hint = null,
  icon,
  tone = 'accent',
  isSelected,
  isPending = false,
  isDisabled = false,
  onPress,
  className,
  ...props
}: PickerChoiceProps) {
  const haptics = useHaptics();
  const fontScaledSize = useFontScaledSize();
  const isAccent = isSelected && tone === 'accent';

  return (
    <PressableFeedback
      accessibilityRole="radio"
      accessibilityLabel={compact([label, hint]).join(', ')}
      accessibilityState={{ checked: isSelected, busy: isPending, disabled: isDisabled }}
      isDisabled={isDisabled}
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      className={cn(
        'min-h-13.5 flex-row items-center gap-2.5 rounded-3xl px-4 py-1',
        isSelected && 'bg-default',
        isAccent && 'bg-accent-soft',
        isDisabled && !isPending && 'opacity-disabled',
        className,
      )}
      {...props}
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
      {isPending && <Spinner size="sm" />}
      {isSelected && !isPending && (
        <CheckIcon
          width={fontScaledSize(20)}
          height={fontScaledSize(20)}
          colorClassName={cn('text-accent', isAccent && 'text-accent-soft-foreground')}
        />
      )}
    </PressableFeedback>
  );
}

function PickerChoiceLoading({ icon }: { icon?: ReactNode }) {
  return (
    <HStack align="center" gap={10} className="min-h-13.5 px-4 py-1">
      {icon}
      <TextSkeleton size="b1" className="w-24" />
    </HStack>
  );
}
PickerChoice.Loading = PickerChoiceLoading;
