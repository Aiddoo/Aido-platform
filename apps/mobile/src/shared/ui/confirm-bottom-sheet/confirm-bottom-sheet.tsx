import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { noop } from 'es-toolkit';
import { useState } from 'react';

import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import { useDismissKeyboardOnOpen } from '../bottom-sheet/use-dismiss-keyboard-on-open';
import { Button } from '../button/button';
import { ButtonGroup } from '../button/button-group';
import { VStack } from '../v-stack/v-stack';
import type { ConfirmBottomSheetProps } from './confirm-bottom-sheet.types';

/** 진행 상태를 스스로 갖는다. overlay로 띄우면 열 때의 화면이 굳고, route가 그리면 내용이 그대로 바뀐다 */
export function ConfirmBottomSheet({
  title,
  description,
  confirmLabel,
  confirmVariant = 'primary',
  cancelLabel,
  confirmTestID,
  isConfirmDisabled = false,
  onConfirm,
  isOpen,
  onFinish,
  onOpenChange,
  onCloseStart,
  onFocusReturn,
}: ConfirmBottomSheetProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  useDismissKeyboardOnOpen(isOpen);

  const handleConfirm = async () => {
    if (onConfirm == null) {
      onFinish(true);
      return;
    }
    setIsConfirming(true);
    try {
      await onConfirm();
      onFinish(true);
    } catch {
      // 실패 안내·보고는 onConfirm의 mutation 전역 피드백이 이미 했다. 시트를 남겨 다시 누르거나 취소하게 한다
      setIsConfirming(false);
    }
  };
  // isConfirming은 다음 렌더에야 켜져 같은 프레임의 두 번째 탭이 onConfirm을 한 번 더 부른다. 실패는 handleConfirm이 받는다
  const handleConfirmPress = useSingleTap(() => {
    // 취소한 뒤 내려가는 동안에도 버튼이 남아 있다
    if (!isOpen) {
      return;
    }
    handleConfirm().catch(noop);
  });

  const confirmButton = (
    <Button
      testID={confirmTestID}
      variant={confirmVariant}
      isDisabled={isConfirmDisabled}
      isLoading={isConfirming}
      onPress={handleConfirmPress}
    >
      {confirmLabel}
    </Button>
  );

  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onCloseStart={onCloseStart}
      onFocusReturn={onFocusReturn}
      isDismissible={!isConfirming}
      footer={
        cancelLabel == null ? (
          confirmButton
        ) : (
          <ButtonGroup
            primary={confirmButton}
            secondary={
              <Button variant="tertiary" isDisabled={isConfirming} onPress={() => onFinish(false)}>
                {cancelLabel}
              </Button>
            }
          />
        )
      }
    >
      <VStack gap={12}>
        <BottomSheet.Decoration />
        <VStack gap={6}>
          <BottomSheet.Title>{title}</BottomSheet.Title>
          {description != null && <BottomSheet.Description>{description}</BottomSheet.Description>}
        </VStack>
      </VStack>
    </BottomSheet>
  );
}
