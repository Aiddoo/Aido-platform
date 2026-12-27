import { cn } from '@src/shared/utils/cn';
import { compact } from 'es-toolkit';
import { Radio, RadioGroup, useRadioGroup } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

import { Box } from '../box/box';
import { Text } from '../text/text';
import { VStack } from '../v-stack/v-stack';
import { WordWrapText } from '../word-wrap-text/word-wrap-text';

interface ChoiceOptionProps extends Omit<
  ComponentProps<typeof RadioGroup.Item>,
  'children' | 'variant'
> {
  title: string;
  description?: string;
  tone?: 'default' | 'danger';
  /** 고른 뒤에만 보이는 다음 고르기(옮길 카테고리 등) */
  children?: ReactNode;
}

/** 까닭을 읽고 하나를 고르는 큰 줄. `RadioGroup` 안에 둔다 */
export function ChoiceOption({
  value,
  title,
  description,
  tone = 'default',
  children,
  className,
  ...props
}: ChoiceOptionProps) {
  const { value: selectedValue } = useRadioGroup();
  const isSelected = selectedValue === value;
  const isDanger = tone === 'danger';

  return (
    <Box
      className={cn(
        'rounded-3xl border-2 border-transparent bg-default',
        isSelected && (isDanger ? 'border-danger' : 'border-accent'),
        className,
      )}
    >
      <RadioGroup.Item
        value={value}
        // 라디오 루트가 글자를 묶어 읽지 않는 기기에서도 줄 이름이 읽히게 한다
        accessibilityLabel={compact([title, description]).join(', ')}
        className="min-h-15 px-4 py-2.5 disabled:opacity-disabled"
        {...props}
      >
        <VStack className="flex-1">
          <Text size="b2" weight="bold" color={isDanger && isSelected ? 'danger' : 'default'}>
            {title}
          </Text>
          {description != null && (
            <WordWrapText size="b4" color="muted">
              {description}
            </WordWrapText>
          )}
        </VStack>
        <Radio>
          <Radio.Indicator className={cn(isDanger && isSelected && 'border-danger')}>
            <Radio.IndicatorThumb className={cn(isDanger && 'bg-danger')} />
          </Radio.Indicator>
        </Radio>
      </RadioGroup.Item>
      {/* 누름 안에 넣으면 라디오 하나로 묶여 화면 읽기가 안쪽 버튼에 닿지 못한다 */}
      {children != null && isSelected && <Box className="px-3 pb-3">{children}</Box>}
    </Box>
  );
}
