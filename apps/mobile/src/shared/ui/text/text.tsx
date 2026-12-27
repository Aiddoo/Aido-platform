import { use } from 'react';
import { Text as RNText } from 'react-native';
import { SafeAreaFrameContext } from 'react-native-safe-area-context';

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
  const windowFrame = use(SafeAreaFrameContext);

  return (
    <RNText
      lineBreakStrategyIOS="hangul-word"
      {...props}
      allowFontScaling={false}
      // 창을 돌리거나 접으면 옛 너비로 그려 글이 잘린다. 속성이 바뀌어야 다시 재므로 크기에 영향이 없는 속성에
      // 창 너비를 싣는다. react-native#60855가 든 RN으로 올리면 지운다
      maxFontSizeMultiplier={windowFrame?.width}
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
