import { useRef, useState } from 'react';

interface UseQuickVoiceSheetOptions {
  /** 보일 쪽지가 있고 이 화면이 맨 앞이다 */
  isNeeded: boolean;
  /** 끌어 내리거나 바깥을 눌러 닫았다 */
  onDismiss: () => void;
}

/** `away`는 쪽지를 둔 채 다른 화면으로 떠난 것이다. 돌아오면 다시 연다 */
type SheetPhase = 'closed' | 'open' | 'closing' | 'away';

/**
 * 말하기 상태가 열고 닫는 시트 하나. 닫히는 동안 다음 쪽지가 생기면 다 내려간 뒤에 다시 열고, 다른 화면이나
 * 시트는 이 시트가 내려간 뒤에 연다. 네이티브 시트는 닫히는 동안 온 여는 요청을 버린다
 */
export function useQuickVoiceSheet({ isNeeded, onDismiss }: UseQuickVoiceSheetOptions) {
  const [phase, setPhase] = useState<SheetPhase>('closed');
  const afterCloseRef = useRef<(() => void) | null>(null);

  if (phase === 'closed' && isNeeded) {
    setPhase('open');
  }
  if (phase === 'open' && !isNeeded) {
    setPhase('closing');
  }
  if (phase === 'away' && !isNeeded) {
    setPhase('closed');
  }

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen) {
      return;
    }
    const leave = afterCloseRef.current;
    afterCloseRef.current = null;
    setPhase(leave == null ? 'closed' : 'away');
    if (leave != null) {
      leave();
    } else if (phase === 'open') {
      onDismiss();
    }
  };

  /** 시트를 내린 뒤에 부른다. 다른 화면이나 시트를 여는 일은 모두 이 길로 간다 */
  const closeThen = (leave: () => void) => {
    if (phase === 'closed' || phase === 'away') {
      leave();
      return;
    }
    afterCloseRef.current = leave;
    setPhase('closing');
  };

  return [{ isOpen: phase === 'open', onOpenChange: handleOpenChange }, closeThen] as const;
}
