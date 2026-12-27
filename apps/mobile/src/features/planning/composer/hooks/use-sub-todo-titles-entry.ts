import type { SubTodoTitlesInputHandle } from '@src/features/planning/todo/components/sub-todo-titles-input';
import { type RefObject, useRef, useState } from 'react';

interface SubTodoTitlesEntry {
  inputRef: RefObject<SubTodoTitlesInputHandle | null>;
  /** 아직 쓴 하위 할 일이 없어도 빈 칸을 보인다 */
  isOpened: boolean;
  /** "더 보기"에서 하위 할 일을 골랐다. 그 시트가 닫히면 새 칸으로 간다 */
  open: () => void;
  /** 빈 칸을 접고 제목 칸으로 돌아간다 */
  close: () => void;
  /** 고르기 시트가 닫힐 때 쓰던 칸으로 키보드를 돌린다 */
  returnFocus: () => void;
}

/** 작성 창의 하위 할 일 칸을 열고 닫으며, 고르기 시트가 닫힌 뒤 커서가 갈 칸을 정한다 */
export function useSubTodoTitlesEntry(focusTitle: () => void): SubTodoTitlesEntry {
  const inputRef = useRef<SubTodoTitlesInputHandle>(null);
  const [isOpened, setIsOpened] = useState(false);
  // 고른 답이 먼저 오고 시트는 그 뒤에 닫힌다. 닫힐 때 제목 칸이 커서를 가져가지 않게 기억해 둔다
  const isFocusPendingRef = useRef(false);

  return {
    inputRef,
    isOpened,
    open: () => {
      isFocusPendingRef.current = true;
      setIsOpened(true);
    },
    close: () => {
      setIsOpened(false);
      focusTitle();
    },
    returnFocus: () => {
      if (!isFocusPendingRef.current) {
        focusTitle();

        return;
      }
      isFocusPendingRef.current = false;
      // 커서는 시트가 키보드를 내린 뒤 여기서 한 번만 준다. 그 전에 주면 두 번째 focus가 무시돼 키보드가 내려간 채 남는다
      requestAnimationFrame(() => inputRef.current?.focusNewRow());
    },
  };
}
