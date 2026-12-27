import { type ReactNode } from 'react';

import { useOverlay } from './use-overlay';

interface KeyboardSheetControl {
  isOpen: boolean;
  /** 시트가 다 내려간 뒤 보내는 `false`에 트리에서 지운다. 떠 있을 때 부르면 네이티브 시트가 빈 채로 화면에 남는다 */
  onOpenChange: (isOpen: boolean) => void;
  /** 저장이나 보내기를 마치고 닫을 때. 시트를 내리는 애니메이션을 시작한다 */
  close: () => void;
}

/** 폼이 `footer`를 가져 `KeyboardBottomSheet`를 스스로 그리는 내용을 띄운다. route 문맥이 없는 입력 시트(친구 할 일 콕, 계획 고치기)다 */
export function useOpenKeyboardSheet() {
  const overlay = useOverlay();

  return (render: (sheet: KeyboardSheetControl) => ReactNode) => {
    overlay.open(({ isOpen, close, unmount }) =>
      render({
        isOpen,
        onOpenChange: (nextIsOpen) => {
          if (!nextIsOpen) {
            unmount();
          }
        },
        close,
      }),
    );
  };
}
