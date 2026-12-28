import { type RefObject, useRef, useState } from 'react';
import type { TextInputProps } from 'react-native';

import { FIELD_COLOR_PROPS } from './field-color-props';
import { type FocusedFieldNode, useReportFocusedField } from './focused-field';
import type { TextFieldProps } from './input.types';

type TextFieldOptions = Omit<
  TextFieldProps,
  'counter' | 'className' | 'errorMessage' | 'isInvalid'
>;

interface TextFieldBindings {
  isFocused: boolean;
  fieldProps: {
    ref: RefObject<FocusedFieldNode | null>;
    onLayout: () => void;
  };
  inputProps: TextInputProps & Pick<TextFieldProps, 'ref'>;
}

export function useTextField({
  label,
  isDisabled = false,
  accessibilityLabel,
  onChange,
  onFocus,
  onBlur,
  readOnly,
  ...props
}: TextFieldOptions): TextFieldBindings {
  const [isFocused, setIsFocused] = useState(false);
  const fieldRef = useRef<FocusedFieldNode | null>(null);
  const reportFocusedField = useReportFocusedField(fieldRef);

  const fieldProps = {
    ref: fieldRef,
    onLayout: () => {
      // 키보드를 띄운 뒤 오류 문구나 입력 줄 수가 바뀌면 칸 전체 위치를 다시 알린다
      if (isFocused) {
        reportFocusedField(true);
      }
    },
  };
  const inputProps: TextFieldBindings['inputProps'] = {
    allowFontScaling: false,
    ...FIELD_COLOR_PROPS,
    ...props,
    accessibilityLabel: accessibilityLabel ?? label,
    'aria-disabled': isDisabled || props['aria-disabled'],
    // React Native는 readOnly를 editable보다 먼저 적용한다.
    readOnly: isDisabled || readOnly,
    onChangeText: onChange,
    onFocus: (event) => {
      setIsFocused(true);
      reportFocusedField(true);
      onFocus?.(event);
    },
    onBlur: (event) => {
      setIsFocused(false);
      reportFocusedField(false);
      onBlur?.(event);
    },
  };

  return { isFocused, fieldProps, inputProps };
}
