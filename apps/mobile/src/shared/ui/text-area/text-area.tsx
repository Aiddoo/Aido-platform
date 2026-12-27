import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { cn } from '@src/shared/utils/cn';
import { useRef, useState } from 'react';
import { TextInput } from 'react-native';

import { Box } from '../box/box';
import { FIELD_COLOR_PROPS } from '../input/field-color-props';
import { FieldLabel } from '../input/field-label';
import { FieldMessage } from '../input/field-message';
import { type FocusedFieldNode, useReportFocusedField } from '../input/focused-field';
import { fieldBoxVariants } from '../input/input.variants';
import { TextHighlighter } from '../text-highlighter/text-highlighter';
import type { TextAreaProps, TextAreaVariant } from './text-area.types';
import { textAreaContainerVariants, textAreaTextVariants } from './text-area.variants';

// 내용만큼 늘어나는 칸이 스스로 스크롤하면 줄이 늘 때 앞줄이 밀려 가려진다
function getScrollEnabled(variant: TextAreaVariant, shouldGrowWithContent: boolean) {
  if (variant === 'title' || variant === 'row') {
    return false;
  }

  return shouldGrowWithContent ? true : undefined;
}

export function TextArea({
  ref,
  variant = 'filled',
  label,
  isDisabled = false,
  isInvalid = false,
  errorMessage,
  counter,
  shouldPreserveErrorSpace = true,
  shouldGrowWithContent = false,
  highlights = [],
  className,
  value,
  onChange,
  onFocus,
  onBlur,
  onLayout,
  onContentSizeChange,
  ...props
}: TextAreaProps) {
  const [isFocused, setIsFocused] = useState(false);
  const fieldRef = useRef<FocusedFieldNode | null>(null);
  const reportFocusedField = useReportFocusedField(fieldRef);
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const [verticalChromeHeight, setVerticalChromeHeight] = useState<number | null>(null);
  const layoutMeasurementsRef = useRef<{
    containerHeight?: number;
    inputHeight?: number;
  }>({});
  const hasMeasuredVerticalChromeRef = useRef(false);
  const { fontScale } = useFontScale();
  const textClassName = textAreaTextVariants({ variant });
  const growingContainerStyle =
    shouldGrowWithContent && contentHeight != null && verticalChromeHeight != null
      ? {
          height: Math.ceil(contentHeight + verticalChromeHeight),
        }
      : undefined;

  const recordLayoutMeasurement = (
    measurement: { containerHeight: number } | { inputHeight: number },
  ) => {
    if (!shouldGrowWithContent || hasMeasuredVerticalChromeRef.current) {
      return;
    }

    layoutMeasurementsRef.current = { ...layoutMeasurementsRef.current, ...measurement };
    const { containerHeight, inputHeight } = layoutMeasurementsRef.current;
    if (containerHeight == null || inputHeight == null) {
      return;
    }

    hasMeasuredVerticalChromeRef.current = true;
    setVerticalChromeHeight(Math.max(containerHeight - inputHeight, 0));
  };

  return (
    <Box
      ref={fieldRef}
      gap={8}
      className={cn(variant === 'bare' && 'flex-1')}
      onLayout={() => {
        // 내용에 맞춰 자라거나 오류 문구가 늘면 칸 전체를 다시 알린다
        if (isFocused) {
          reportFocusedField(true);
        }
      }}
    >
      <Box gap={6} className={cn(variant === 'bare' && 'flex-1')}>
        {label != null && (
          <FieldLabel isFocused={isFocused} isInvalid={isInvalid}>
            {label}
          </FieldLabel>
        )}
        <Box
          style={growingContainerStyle}
          className={cn(
            variant === 'filled' && fieldBoxVariants({ isFocused, isInvalid }),
            textAreaContainerVariants({ variant, isDisabled }),
            className,
          )}
          onLayout={(event) => {
            recordLayoutMeasurement({ containerHeight: event.nativeEvent.layout.height });
          }}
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
            ref={ref}
            value={value}
            accessibilityLabel={label}
            allowFontScaling={false}
            editable={!isDisabled}
            multiline
            scrollEnabled={getScrollEnabled(variant, shouldGrowWithContent)}
            textAlignVertical="top"
            className={textClassName}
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
            onLayout={(event) => {
              recordLayoutMeasurement({ inputHeight: event.nativeEvent.layout.height });
              onLayout?.(event);
            }}
            onContentSizeChange={(event) => {
              if (shouldGrowWithContent) {
                setContentHeight(event.nativeEvent.contentSize.height);
              }
              onContentSizeChange?.(event);
            }}
          />
        </Box>
      </Box>
      {(shouldPreserveErrorSpace || errorMessage != null || counter != null) && (
        <FieldMessage message={errorMessage} counter={counter} />
      )}
    </Box>
  );
}
