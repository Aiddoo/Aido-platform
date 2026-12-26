import type { ComponentProps } from 'react';

import { BottomSheet } from './bottom-sheet';
import { useDismissKeyboardOnOpen } from './use-dismiss-keyboard-on-open';

type ModalBottomSheetProps = ComponentProps<typeof BottomSheet>;

/** 다른 시트 위에 띄우는 `BottomSheet`. 열릴 때 아래 시트의 키보드를 내린다 */
export function ModalBottomSheet(props: ModalBottomSheetProps) {
  useDismissKeyboardOnOpen(props.isOpen);

  return <BottomSheet {...props} />;
}
