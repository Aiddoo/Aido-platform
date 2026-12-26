import { cn } from '@src/shared/utils/cn';
import { useRef, useState } from 'react';
import { TextInput } from 'react-native';

import { Box } from '../box/box';
import { FIELD_COLOR_PROPS } from './field-color-props';
import { FieldLabel } from './field-label';
import { FieldMessage } from './field-message';
import { type FocusedFieldNode, useReportFocusedField } from './focused-field';
import type { InputProps } from './input.types';
import { fieldBoxVariants } from './input.variants';

export function Input({
  ref,
  label,
  isDisabled = false,
  isInvalid = false,
  errorMessage,
  hasErrorMessage = true,
  counter,
  right,
  className,
  onChange,
  onFocus,
  onBlur,
  ...props
}: InputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const fieldRef = useRef<FocusedFieldNode | null>(null);
  const reportFocusedField = useReportFocusedField(fieldRef);

  return (
    <Box
      ref={fieldRef}
      gap={8}
      onLayout={() => {
        // 오류 문구가 여러 줄이 되는 등 칸 높이가 바뀌면 칸 전체를 다시 알린다
        if (isFocused) {
          reportFocusedField(true);
        }
      }}
    >
      <Box gap={6}>
        {label != null && (
          <FieldLabel isFocused={isFocused} isInvalid={isInvalid}>
            {label}
          </FieldLabel>
        )}
        <Box
          className={cn(
            fieldBoxVariants({ isFocused, isInvalid }),
            'min-h-13 flex-row items-center',
            isDisabled && 'opacity-disabled',
            className,
          )}
        >
          <TextInput
            ref={ref}
            accessibilityLabel={label}
            allowFontScaling={false}
            editable={!isDisabled}
            className="flex-1 py-3 font-medium text-(length:--text-b1) text-foreground"
            {...FIELD_COLOR_PROPS}
            {...props}
            onChangeText={onChange}
            onFocus={(event) => {
              setIsFocused(true);
              reportFocusedField(true);
              onFocus?.(event);
            }}
            onBlur={(event) => {
              setIsFocused(false);
              reportFocusedField(false);
              onBlur?.(event);
            }}
          />
          {right != null && <Box className="ml-3">{right}</Box>}
        </Box>
      </Box>
      {hasErrorMessage && <FieldMessage message={errorMessage} counter={counter} />}
    </Box>
  );
}
