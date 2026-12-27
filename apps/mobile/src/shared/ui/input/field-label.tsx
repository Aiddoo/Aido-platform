import { Text } from '../text/text';
import type { TextColor } from '../text/text.types';

interface FieldState {
  isFocused: boolean;
  isInvalid: boolean;
}

interface FieldLabelProps extends FieldState {
  children: string;
}

function getLabelColor({ isFocused, isInvalid }: FieldState): TextColor {
  if (isInvalid) {
    return 'danger';
  }

  return isFocused ? 'accent' : 'muted';
}

/** 칸 위의 이름. 적는 동안과 오류일 때 테두리와 같은 뜻의 색이 된다 */
export function FieldLabel({ children, ...state }: FieldLabelProps) {
  return (
    <Text size="b4" weight="semibold" color={getLabelColor(state)}>
      {children}
    </Text>
  );
}
