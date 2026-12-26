import { type ReactNode, useEffect, useLayoutEffect, useState } from 'react';

interface OverlayRenderBaseProps {
  isOpen: boolean;
  unmount: () => void;
}

export type OverlayRender = (props: OverlayRenderBaseProps & { close: () => void }) => ReactNode;

export type OverlayAsyncRender<T> = (
  props: OverlayRenderBaseProps & { close: (value: T) => void },
) => ReactNode;

interface OverlayPresenterProps<T> {
  render: OverlayAsyncRender<T>;
  onUnmount: () => void;
  onResolve: (value: T) => void;
  dismissedValue: T;
  /** 부른 화면이 사라져 걷는 중. 닫힘 애니메이션이 끝나면 내용이 `unmount`를 부른다 */
  isClosing: boolean;
}

export function OverlayPresenter<T>({
  render,
  onUnmount,
  onResolve,
  dismissedValue,
  isClosing,
}: OverlayPresenterProps<T>) {
  const [isOpen, setIsOpen] = useState(true);

  const close = (value: T) => {
    onResolve(value);
    setIsOpen(false);
  };

  // 걷히는 시트가 닫히며 보내는 답(사용자가 닫음)보다 먼저 끝낸다
  useLayoutEffect(() => {
    if (isClosing) {
      onResolve(dismissedValue);
    }
  }, [isClosing, onResolve, dismissedValue]);

  // unmount·다시 열기·resetKey를 한 곳에서 끝낸다. close가 먼저 끝냈으면 Promise는 그 값을 유지한다
  useEffect(() => () => onResolve(dismissedValue), [onResolve, dismissedValue]);

  return <>{render({ isOpen: isOpen && !isClosing, close, unmount: onUnmount })}</>;
}
