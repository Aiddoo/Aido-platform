export interface ConfirmBottomSheetOptions {
  title: string;
  description?: string;
  confirmLabel: string;
  /** 되돌릴 수 없는 일은 `danger` */
  confirmVariant?: 'primary' | 'danger';
  /** 생략하면 확인 버튼 하나만 폭 가득 보인다 */
  cancelLabel?: string;
  /** E2E(Maestro)가 확인 버튼을 찾는 testID */
  confirmTestID?: string;
  /** 지울 수 없는 대상처럼 안내만 하고 확인을 막을 때 */
  isConfirmDisabled?: boolean;
  /** 도는 동안 시트를 닫을 수 없고, 던지면 남겨 다시 누를 수 있다. 실패 토스트는 `meta.errorFeedback`이 띄운다 */
  onConfirm?: () => unknown;
  /** `BottomSheet`와 같다. 아래 입력에 다시 포커스하는 일은 답을 받은 뒤가 아니라 여기서 한다 */
  onFocusReturn?: () => void;
}

export interface ConfirmBottomSheetProps extends ConfirmBottomSheetOptions {
  isOpen: boolean;
  /** 확인이 끝나면 true, 취소 버튼은 false. 끌어 내리거나 바깥을 눌러 닫으면 부르지 않는다 */
  onFinish: (isConfirmed: boolean) => void;
  /** `BottomSheet`와 같다. `false`는 닫힘 애니메이션이 끝난 뒤에 온다 */
  onOpenChange: (isOpen: boolean) => void;
  onCloseStart?: () => void;
}
