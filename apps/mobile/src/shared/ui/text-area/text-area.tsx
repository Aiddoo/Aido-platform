import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { cn } from '@src/shared/utils/cn';
import { useRef, useState } from 'react';
import { TextInput } from 'react-native';

import { Box } from '../box/box';
import { HStack } from '../h-stack/h-stack';
import { type FocusedFieldNode, useReportFocusedField } from '../input/focused-field';
import { TextHighlighter } from '../text-highlighter/text-highlighter';
import { Text } from '../text/text';
import { TEXT_SIZE_CLASSES } from '../text/text.variants';
import { VStack } from '../v-stack/v-stack';
import type { TextAreaProps, TextAreaVariant } from './text-area.types';
import {
  TEXT_AREA_TEXT_SIZES,
  textAreaContainerVariants,
  textAreaLabelVariants,
  textAreaTextVariants,
} from './text-area.variants';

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
  textSize,
  shouldGrowWithContent = false,
  highlights = [],
  placeholder,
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
  const { resolveSize } = useFontScale();
  const resolvedTextSize = textSize == null ? undefined : resolveSize(textSize);
  const textClassName = cn(
    textAreaTextVariants({ variant, fontSize: resolveSize(TEXT_AREA_TEXT_SIZES[variant]) }),
    resolvedTextSize == null ? undefined : TEXT_SIZE_CLASSES[resolvedTextSize],
  );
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
      className={cn('gap-2', variant === 'bare' && 'flex-1')}
      onLayout={() => {
        // 내용에 맞춰 자라거나 오류 문구가 늘면 칸 전체를 다시 알린다
        if (isFocused) {
          reportFocusedField(true);
        }
      }}
    >
      {label != null && label.length > 0 && (
        <Text size="e1" weight="medium" className={textAreaLabelVariants({ isFocused, isInvalid })}>
          {label}
        </Text>
      )}
      <VStack gap={4} className={cn(variant === 'bare' && 'flex-1')}>
        <Box
          style={growingContainerStyle}
          className={cn(
            textAreaContainerVariants({ variant, isFocused, isDisabled, isInvalid }),
            className,
          )}
          onLayout={(event) => {
            recordLayoutMeasurement({ containerHeight: event.nativeEvent.layout.height });
          }}
        >
          {highlights.length > 0 && (
            <TextHighlighter
              // 글자 크기가 바뀌면 재어 둔 폭을 버린다
              key={textClassName}
              text={value}
              ranges={highlights}
              className={textClassName}
            />
          )}
          <TextInput
            ref={ref}
            value={value}
            onChangeText={onChange}
            allowFontScaling={false}
            // Android는 이 색을 그대로 칠해 고른 글자가 안 읽힌다(iOS는 스스로 옅게 한다)
            selectionColorClassName="accent-main android:accent-main/30"
            selectionHandleColorClassName="accent-main"
            cursorColorClassName="accent-main"
            placeholder={placeholder}
            editable={!isDisabled}
            multiline
            scrollEnabled={getScrollEnabled(variant, shouldGrowWithContent)}
            textAlignVertical="top"
            className={textClassName}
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
            {...props}
          />
        </Box>
        {(shouldPreserveErrorSpace || errorMessage != null || counter != null) && (
          <HStack className="gap-2">
            <Text size="e1" className={cn('flex-1 text-error', !errorMessage && 'opacity-0')}>
              {errorMessage ?? ' '}
            </Text>
            {counter}
          </HStack>
        )}
      </VStack>
    </Box>
  );
}
