import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import type { BottomSheetRef } from 'heroui-native';
import { use, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Keyboard } from 'react-native';

import { ToastLayerClosingContext } from '../toast/toast-layer';

export interface SheetPresentationOptions {
  isOpen: boolean;
  /** `false`는 닫힘 애니메이션이 끝난 뒤에 온다 */
  onOpenChange?: ((isOpen: boolean) => void) | undefined;
  onCloseStart?: (() => void) | undefined;
  /** 내려간 키보드를 아래 시트의 입력에 돌려줄 때 */
  onFocusReturn?: (() => void) | undefined;
}

// Android 시트는 맨 위에 있을 때만 키보드를 따라간다. 위 시트가 남아 있을 때 키보드가 오르면 아래 시트가 그 뒤에 숨는다
const isFocusReturnedAfterClose = process.env.EXPO_OS === 'android';

type SheetPhase = 'closed' | 'opening' | 'open';

/** 네이티브 시트는 스스로 열고 닫힌다. 앱 시트는 `isOpen`으로 다루므로 그 차이를 여기서 한 번만 잇는다 */
export function useSheetPresentation({
  isOpen,
  onOpenChange,
  onCloseStart,
  onFocusReturn,
}: SheetPresentationOptions) {
  const sheetRef = useRef<BottomSheetRef>(null);
  const phaseRef = useRef<SheetPhase>(isOpen ? 'opening' : 'closed');
  // 시트에서 시트로 replace하면 새 화면이 창에 붙기 전에 그려져 `present()`가 거절된다. 처음부터 열린 시트는
  // `initialDetentIndex`로 맡겨 네이티브가 화면이 붙은 뒤에 띄우게 한다
  const [isOpenOnMount, setIsOpenOnMount] = useState(isOpen);
  const [isPresented, setIsPresented] = useState(false);
  const toastLayerClosing = use(ToastLayerClosingContext);
  const reportUnexpectedError = useReportUnexpectedError('bottom_sheet');

  const handleDidDismiss = () => {
    phaseRef.current = 'closed';
    setIsOpenOnMount(false);
    setIsPresented(false);
    onOpenChange?.(false);
  };

  // 열기에 실패하면 닫힌 것으로 알려 route 시트의 투명한 화면이 터치를 막지 않게 한다
  const handleFailure = (error: unknown) => {
    reportUnexpectedError(error);
    handleDidDismiss();
  };

  const present = useEffectEvent(() => {
    if (phaseRef.current !== 'closed') {
      return;
    }
    phaseRef.current = 'opening';
    sheetRef.current?.present().catch(handleFailure);
  });

  // 열기가 끝나기 전에 닫으면 TrueSheet는 열기를 취소하고 닫힘 이벤트를 보내지 않아, 다 열린 뒤 닫는다
  const dismiss = () => {
    if (phaseRef.current === 'open') {
      sheetRef.current?.dismiss().catch(handleFailure);
    }
  };
  const dismissOnClose = useEffectEvent(dismiss);

  useEffect(() => {
    if (isOpen) {
      present();
      return;
    }
    dismissOnClose();
  }, [isOpen]);

  return {
    sheetRef,
    /** 다 올라와 멈췄는지 */
    isPresented,
    ...(isOpenOnMount && { initialDetentIndex: 0 }),
    onDidPresent: () => {
      phaseRef.current = 'open';
      setIsPresented(true);
      if (!isOpen) {
        dismiss();
      }
    },
    onWillDismiss: () => {
      // 키보드 시트가 열린 동안은 keyboard-controller를 꺼 두어(setEnabled) 그 키보드 상태를 믿을 수 없다. 시트 부품은 RN으로 내린다
      Keyboard.dismiss();
      toastLayerClosing?.start();
      onCloseStart?.();
      if (!isFocusReturnedAfterClose) {
        onFocusReturn?.();
      }
    },
    onDidDismiss: () => {
      if (isFocusReturnedAfterClose) {
        onFocusReturn?.();
      }
      handleDidDismiss();
    },
  };
}
