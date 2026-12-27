import { createContext, Fragment, type ReactNode, useLayoutEffect, useRef, useState } from 'react';

import { ToastLayerClosingContext } from '../toast/toast-layer';
import { OverlayStateContext } from './overlay-state-context';

export interface OverlayController {
  mount: (id: string, element: ReactNode) => void;
  unmount: (id: string) => void;
}

export const OverlayContext = createContext<OverlayController | null>(null);

type OverlayEntry = { element: ReactNode; version: number };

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
    // oxlint-disable-next-line react/set-state-in-effect -- resetKey(화면 경로)가 바뀌면 떠 있던 오버레이를 한 번에 걷는다
    setOverlays((previous) => (previous.size === 0 ? previous : new Map()));
  }, [resetKey]);

  const mount = (id: string, element: ReactNode) => {
    const version = ++versionRef.current;
    setOverlays((previous) => {
      const next = new Map(previous);
      next.set(id, { element, version });
      return next;
    });
  };

  const unmount = (id: string) => {
    setOverlays((previous) => {
      const next = new Map(previous);
      next.delete(id);
      return next;
    });
  };

  const controller = { mount, unmount };
  const state = { hasActiveOverlay: overlays.size > 0 };

  return (
    <OverlayContext value={controller}>
      <OverlayStateContext value={state}>
        {children}
        {/* overlay로 띄운 시트는 route 시트가 아니라, 닫혀도 route의 토스트 면을 닫지 않는다 */}
        <ToastLayerClosingContext value={null}>
          {[...overlays.entries()].map(([id, { element, version }]) => (
            <Fragment key={`${id}-${version}`}>{element}</Fragment>
          ))}
        </ToastLayerClosingContext>
      </OverlayStateContext>
    </OverlayContext>
  );
}
