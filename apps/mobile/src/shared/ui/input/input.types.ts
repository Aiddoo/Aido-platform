import type { ReactNode, Ref } from 'react';
import type { TextInputInstance, TextInputProps } from 'react-native';

export interface TextFieldProps extends Omit<
  TextInputProps,
  'value' | 'defaultValue' | 'onChange' | 'onChangeText'
> {
  ref?: Ref<TextInputInstance>;
  value: string;
  onChange: (value: string) => void;
  /** 칸 위의 이름. 읽기 도구도 칸 이름으로 읽는다 */
  label?: string;
  isDisabled?: boolean;
  isInvalid?: boolean;
  errorMessage?: string;
  /** 오류 문장 줄의 오른쪽(글자 수) */
  counter?: ReactNode;
  className?: string;
}

export interface InputProps extends TextFieldProps {
  /** 오류 문장 줄을 둘지. 칸 아래 다른 안내가 오류를 대신 알리면 끈다 */
  hasErrorMessage?: boolean;
  /** 칸 안 오른쪽. 비밀번호 보기 버튼 */
  right?: ReactNode;
}
