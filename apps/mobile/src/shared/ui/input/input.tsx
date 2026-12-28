import { cn } from '@src/shared/utils/cn';
import { TextInput } from 'react-native';

import { Box } from '../box/box';
import { FieldLabel } from './field-label';
import { FieldMessage } from './field-message';
import type { InputProps } from './input.types';
import { fieldBoxVariants } from './input.variants';
import { useTextField } from './use-text-field';

export function Input({
  label,
  isDisabled = false,
  isInvalid = false,
  errorMessage,
  hasErrorMessage = true,
  counter,
  right,
  className,
  ...props
}: InputProps) {
  const { isFocused, fieldProps, inputProps } = useTextField({ ...props, label, isDisabled });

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
            fieldBoxVariants({ isFocused, isInvalid }),
            'min-h-13 flex-row items-center',
            isDisabled && 'opacity-disabled',
            className,
          )}
        >
          <TextInput
            className="flex-1 py-3 font-medium text-(length:--text-b1) text-foreground"
            {...inputProps}
          />
          {right != null && <Box className="ml-3">{right}</Box>}
        </Box>
      </Box>
      {hasErrorMessage && <FieldMessage message={errorMessage} counter={counter} />}
    </Box>
  );
}
