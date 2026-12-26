import type { ReactNode, Ref } from 'react';
import type { TextInputInstance, TextInputProps } from 'react-native';

import type { TextRange } from '../text-highlighter/text-highlighter.geometry';

export type TextAreaVariant = 'filled' | 'plain' | 'bare' | 'title' | 'row';

export interface TextAreaProps extends Omit<
  TextInputProps,
  'value' | 'defaultValue' | 'onChange' | 'onChangeText'
> {
  ref?: Ref<TextInputInstance>;
  value: string;
  onChange: (value: string) => void;
  variant?: TextAreaVariant;
  /** 칸 위의 이름. 읽기 도구도 칸 이름으로 읽는다 */
  label?: string;
  isDisabled?: boolean;
  isInvalid?: boolean;
  errorMessage?: string;
  /** 오류 문구 줄 오른쪽(글자 수 등). 칸에 함께 넣어야 키보드가 올라올 때 칸과 같이 보인다 */
  counter?: ReactNode;
  shouldPreserveErrorSpace?: boolean;
  /** 형광펜처럼 바탕을 칠할 글의 자리. 앞에서부터 겹치지 않게 준다. 여백이 없는 `title`에서 쓴다 */
  highlights?: readonly TextRange[];
  shouldGrowWithContent?: boolean;
  className?: string;
}
