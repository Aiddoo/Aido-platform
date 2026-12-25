import { Text as RNText } from 'react-native';

import type { TextProps } from './text.types';
import { textVariants } from './text.variants';

/** 크기는 앱의 글자 크기 설정이 정하고, 한글은 iOS에서도 단어 단위로 줄을 바꾼다 */
export function Text({
  size,
  weight,
  color,
  align,
  strikethrough,
  underline,
  className,
  ...props
}: TextProps) {
  return (
    <RNText
      lineBreakStrategyIOS="hangul-word"
      {...props}
      allowFontScaling={false}
      className={textVariants({
        size,
        weight,
        color,
        align,
        strikethrough,
        underline,
        className,
      })}
    />
  );
}
