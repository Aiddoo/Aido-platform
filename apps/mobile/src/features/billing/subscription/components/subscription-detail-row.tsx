import { HStack, Text, type TextColor, TextSkeleton } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';

interface SubscriptionDetailRowProps extends Omit<ComponentProps<typeof HStack>, 'children'> {
  label: string;
  value: string;
  valueColor?: TextColor;
}

/** 구독의 이름과 값 한 줄. 값이 길면 이름 아래 줄로 내려가 큰 글자와 영어에서도 잘리지 않는다 */
export function SubscriptionDetailRow({
  label,
  value,
  valueColor,
  className,
  ...props
}: SubscriptionDetailRowProps) {
  return (
    <HStack
      align="center"
      justify="between"
      className={cn('min-h-11 flex-wrap gap-x-4 py-2', className)}
      {...props}
    >
      <Text size="b3" color="muted">
        {label}
      </Text>
      <Text size="b3" weight="bold" color={valueColor} className="tabular-nums">
        {value}
      </Text>
    </HStack>
  );
}

function SubscriptionDetailRowLoading({ label }: Pick<SubscriptionDetailRowProps, 'label'>) {
  return (
    <HStack align="center" justify="between" className="min-h-11 flex-wrap gap-x-4 py-2">
      <Text size="b3" color="muted">
        {label}
      </Text>
      <TextSkeleton size="b3" className="w-24" />
    </HStack>
  );
}
SubscriptionDetailRow.Loading = SubscriptionDetailRowLoading;
