import { type PropsWithChildren, use, useRef } from 'react';
import { View } from 'react-native';

import { FocusedFieldContext, type FocusedFieldNode } from './focused-field';

/** 이메일·비밀번호처럼 이어 쓰는 칸들을 한 칸으로 알려, 자리가 되면 다음 칸까지 키보드 버튼 위에 보이게 한다 */
export function FocusedFieldGroup({ children }: PropsWithChildren) {
  const report = use(FocusedFieldContext);
  const groupRef = useRef<FocusedFieldNode | null>(null);
  const focusedFieldRef = useRef<FocusedFieldNode | null>(null);

  const reportGroup = (field: FocusedFieldNode, isFocused: boolean) => {
    // 묶음 안에서 옮기면 앞 칸의 blur가 새 칸의 focus보다 늦게 올 수 있다. 늦은 blur가 묶음을 지우지 않게 한다
    if (!isFocused && focusedFieldRef.current !== field) {
      return;
    }
    focusedFieldRef.current = isFocused ? field : null;
    if (groupRef.current != null) {
      report?.(groupRef.current, isFocused);
    }
  };

  return (
    <FocusedFieldContext value={reportGroup}>
      <View ref={groupRef}>{children}</View>
    </FocusedFieldContext>
  );
}
