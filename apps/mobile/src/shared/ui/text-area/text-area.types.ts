import type { TextFieldProps } from '../input/input.types';
import type { TextRange } from '../text-highlighter/text-highlighter.geometry';

type TextAreaVariant = 'filled' | 'title' | 'row';

export interface TextAreaProps extends TextFieldProps {
  variant?: TextAreaVariant;
  shouldPreserveErrorSpace?: boolean;
  /** 형광펜처럼 바탕을 칠할 글의 자리. 앞에서부터 겹치지 않게 준다. 여백이 없는 `title`에서 쓴다 */
  highlights?: readonly TextRange[];
}
