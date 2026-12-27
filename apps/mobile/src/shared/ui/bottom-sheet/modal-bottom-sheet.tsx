import type { ComponentProps } from 'react';

import { BottomSheet } from './bottom-sheet';
import { useDismissKeyboardOnOpen } from './use-dismiss-keyboard-on-open';

interface ModalBottomSheetProps extends Omit<ComponentProps<typeof BottomSheet>, 'onOpenChange'> {
  /** 닫기가 시작되는 순간 불린다. overlay는 여기서 값을 돌려준다 */
  onOpenChange: (isOpen: boolean) => void;
  /** 닫기 애니메이션이 끝난 뒤 불린다. overlay는 여기서 내용을 지운다 */
  onExit: () => void;
}

export function ModalBottomSheet({
  isOpen,
  onOpenChange,
  onCloseStart,
  onExit,
  ...sheetProps
}: ModalBottomSheetProps) {
  useDismissKeyboardOnOpen(isOpen);

  return (
    <BottomSheet
      {...sheetProps}
      isOpen={isOpen}
      onCloseStart={() => {
        onCloseStart?.();
        onOpenChange(false);
      }}
      onOpenChange={onExit}
    />
  );
}
