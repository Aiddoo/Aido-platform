import { noop } from 'es-toolkit';
import {
  type ComponentRef,
  createContext,
  type PropsWithChildren,
  type RefObject,
  use,
  useEffect,
  useRef,
} from 'react';
import type { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type TodoRowNode = ComponentRef<typeof View>;

/** 밝힌 줄을 화면 위에서 3분의 1 자리에 둔다. 앞뒤 줄이 함께 보여 어디에 들어갔는지 알 수 있다 */
const REVEALED_ROW_POSITION = 1 / 3;

const TodoRevealContext = createContext<(row: TodoRowNode) => void>(noop);

interface TodoRevealProviderProps extends PropsWithChildren {
  scrollRef: RefObject<ComponentRef<typeof ScrollView> | null>;
}

/** 줄을 감싼 스크롤을 움직인다. 이미 보이는 줄이면 그대로 둔다 */
export function TodoRevealProvider({ scrollRef, children }: TodoRevealProviderProps) {
  const { bottom: bottomInset } = useSafeAreaInsets();

  const reveal = (row: TodoRowNode) => {
    const scroll = scrollRef.current;
    const content = scroll?.getInnerViewRef();
    if (scroll == null || content == null) {
      return;
    }
    scroll.measureInWindow((_scrollX, viewportTop, _scrollWidth, viewportHeight) => {
      row.measureInWindow((_rowX, rowTop, _rowWidth, rowHeight) => {
        const viewportBottom = viewportTop + viewportHeight - bottomInset;
        if (viewportTop <= rowTop && rowTop + rowHeight <= viewportBottom) {
          return;
        }
        row.measureLayout(content, (_left, top) => {
          scroll.scrollTo({ y: Math.max(top - viewportHeight * REVEALED_ROW_POSITION, 0) });
        });
      });
    });
  };

  return <TodoRevealContext value={reveal}>{children}</TodoRevealContext>;
}

/** 줄이 밝아질 때 화면 밖에 있으면 보이는 곳까지 스크롤한다. 돌려준 ref를 줄에 단다 */
export function useRevealTodoRow(isHighlighted: boolean): RefObject<TodoRowNode | null> {
  const rowRef = useRef<TodoRowNode>(null);
  const reveal = use(TodoRevealContext);

  useEffect(() => {
    if (isHighlighted && rowRef.current != null) {
      reveal(rowRef.current);
    }
  }, [isHighlighted, reveal]);

  return rowRef;
}
