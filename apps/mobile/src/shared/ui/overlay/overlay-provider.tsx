import { mapValues } from 'es-toolkit/map';
import { createContext, Fragment, type ReactNode, useLayoutEffect, useRef, useState } from 'react';

import { ToastLayerClosingContext } from '../toast/toast-layer';
import { OverlayStateContext } from './overlay-state-context';

export interface OverlayController {
  mount: (id: string, render: OverlayEntry['render']) => void;
  /** 닫힘 애니메이션을 시작한다. 떠 있는 네이티브 시트는 트리에서 바로 빼면 화면에 남는다 */
  close: (id: string) => void;
  unmount: (id: string) => void;
}

export const OverlayContext = createContext<OverlayController | null>(null);

interface OverlayEntry {
  render: (state: { isClosing: boolean }) => ReactNode;
  version: number;
  isClosing: boolean;
}

function toClosing(entry: OverlayEntry): OverlayEntry {
  return { ...entry, isClosing: true };
}

export function OverlayProvider({
  children,
  resetKey,
}: {
  children: ReactNode;
  resetKey?: string;
}) {
  const [overlays, setOverlays] = useState<Map<string, OverlayEntry>>(new Map());
  const versionRef = useRef(0);

  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- resetKey(화면 경로)가 바뀌면 떠 있던 오버레이를 한 번에 닫는다
    setOverlays((previous) => (previous.size === 0 ? previous : mapValues(previous, toClosing)));
  }, [resetKey]);

  const mount = (id: string, render: OverlayEntry['render']) => {
    const version = ++versionRef.current;
    setOverlays((previous) => {
      const next = new Map(previous);
      next.set(id, { render, version, isClosing: false });
      return next;
    });
  };

  const close = (id: string) => {
    setOverlays((previous) => {
      const entry = previous.get(id);
      return entry == null ? previous : new Map(previous).set(id, toClosing(entry));
    });
  };

  const unmount = (id: string) => {
    setOverlays((previous) => {
      const next = new Map(previous);
      next.delete(id);
      return next;
    });
  };

  const controller = { mount, close, unmount };
  const state = { hasActiveOverlay: [...overlays.values()].some(({ isClosing }) => !isClosing) };

  return (
    <OverlayContext value={controller}>
      <OverlayStateContext value={state}>
        {children}
        {/* overlay로 띄운 시트는 route 시트가 아니라, 닫혀도 route의 토스트 면을 닫지 않는다 */}
        <ToastLayerClosingContext value={null}>
          {[...overlays.entries()].map(([id, { render, version, isClosing }]) => (
            <Fragment key={`${id}-${version}`}>{render({ isClosing })}</Fragment>
          ))}
        </ToastLayerClosingContext>
      </OverlayStateContext>
    </OverlayContext>
  );
}
