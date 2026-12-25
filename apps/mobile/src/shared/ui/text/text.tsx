import { cn } from '@src/shared/utils/cn';
import { Text as RNText } from 'react-native';

import type { TextProps } from './text.types';
import { TEXT_SHADE_CLASSES, TEXT_TONE_CLASSES, textVariants } from './text.variants';

/** 크기는 앱의 글자 크기 설정이 정하고, 한글은 iOS에서도 단어 단위로 줄을 바꾼다 */
export function Text({
  size,
  weight,
  color,
  tone,
  shade,
  align,
  strikethrough,
  underline,
  className,
  ...props
}: TextProps) {
  const isNeutralTone = tone === 'neutral' || tone == null;

  return (
    <RNText
      lineBreakStrategyIOS="hangul-word"
      {...props}
      allowFontScaling={false}
      className={cn(
        textVariants({ size, weight, color, align, strikethrough, underline }),
        tone != null && TEXT_TONE_CLASSES[tone],
        isNeutralTone && shade != null && TEXT_SHADE_CLASSES[shade],
        className,
      )}
    />
  );
}
