import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { cn } from '@src/shared/utils/cn';
import { TextInput } from 'react-native';

import { Box } from '../box/box';
import { FieldLabel } from '../input/field-label';
import { FieldMessage } from '../input/field-message';
import { fieldBoxVariants } from '../input/input.variants';
import { useTextField } from '../input/use-text-field';
import { TextHighlighter } from '../text-highlighter/text-highlighter';
import type { TextAreaProps } from './text-area.types';
import { textAreaContainerVariants, textAreaTextVariants } from './text-area.variants';

export function TextArea({
  variant = 'filled',
  label,
  isDisabled = false,
  isInvalid = false,
  errorMessage,
  counter,
  shouldPreserveErrorSpace = true,
  highlights = [],
  className,
  value,
  ...props
}: TextAreaProps) {
  const { isFocused, fieldProps, inputProps } = useTextField({
    ...props,
    label,
    isDisabled,
    value,
  });
  const { fontScale } = useFontScale();
  const textClassName = textAreaTextVariants({ variant });

  return (
    <Box {...fieldProps} gap={8}>
      <Box gap={6}>
        {label != null && (
          <FieldLabel isFocused={isFocused} isInvalid={isInvalid}>
            {label}
          </FieldLabel>
        )}
        <Box
          className={cn(
            variant === 'filled' && fieldBoxVariants({ isFocused, isInvalid }),
            textAreaContainerVariants({ variant, isDisabled }),
            className,
          )}
        >
          {highlights.length > 0 && (
            <TextHighlighter
              // 글자 크기가 바뀌면 재어 둔 폭을 버린다
              key={`${fontScale} ${textClassName}`}
              text={value}
              ranges={highlights}
              className={textClassName}
            />
          )}
          <TextInput
            multiline
            // 내용만큼 늘어나는 칸이 스스로 스크롤하면 앞줄이 밀려 가려진다
            scrollEnabled={variant === 'filled' ? undefined : false}
            textAlignVertical="top"
            className={textClassName}
            {...inputProps}
          />
        </Box>
      </Box>
      {(shouldPreserveErrorSpace || errorMessage != null || counter != null) && (
        <FieldMessage message={errorMessage} counter={counter} />
      )}
    </Box>
  );
}
