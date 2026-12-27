import { useOverlay } from '../overlay/use-overlay';
import { ConfirmBottomSheet } from './confirm-bottom-sheet';
import type { ConfirmBottomSheetOptions } from './confirm-bottom-sheet.types';

interface ConfirmBottomSheetActions {
  openAsync: (options: ConfirmBottomSheetOptions) => Promise<boolean>;
}

/** 확인 시트를 띄우고 사용자가 확인했는지 돌려준다. 닫기·취소, 답 없이 사라짐은 false다 */
export function useConfirmBottomSheet(): ConfirmBottomSheetActions {
  const overlay = useOverlay();

  return {
    openAsync: (options) =>
      overlay.openAsync<boolean>(
        ({ isOpen, close, unmount }) => (
          <ConfirmBottomSheet
            {...options}
            isOpen={isOpen}
            onFinish={close}
            onCloseStart={() => {
              options.onCloseStart?.();
              // 버튼으로 이미 답했으면 첫 답이 남고, 끌어 내렸으면 여기서 false가 된다
              close(false);
            }}
            onOpenChange={unmount}
          />
        ),
        { dismissedValue: false },
      ),
  };
}
