import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import { type Href, useNavigation, useRouter } from 'expo-router';
import { use, useEffect, useEffectEvent, useRef, useState } from 'react';

import { ToastLayerClosingContext } from '../toast/toast-layer';
import { exitSheetRoute, type SheetRouteExit } from './sheet-route';

const BACK: SheetRouteExit = { type: 'back' };

/** 애니메이션이 끝나 `onOpenChange(false)`가 오면 route를 한 번만 떠난다 */
interface SheetRouteActions {
  isOpen: boolean;
  close: (next?: SheetRouteExit) => void;
  exit: (next?: SheetRouteExit) => void;
  onOpenChange: (isOpen: boolean) => void;
}

export function useSheetRoute(fallbackHref: Href): SheetRouteActions {
  const router = useRouter();
  const navigation = useNavigation();
  const toastLayerClosing = use(ToastLayerClosingContext);
  const [visibility, setVisibility] = useState<'open' | 'closing' | 'covered'>('open');
  const pendingExitRef = useRef<SheetRouteExit>(BACK);
  const hasExitedRef = useRef(false);
  const isCloseRequestedRef = useRef(false);

  const exit = (next: SheetRouteExit = pendingExitRef.current) => {
    if (hasExitedRef.current) {
      return;
    }
    hasExitedRef.current = true;
    setVisibility('closing');
    toastLayerClosing?.start();
    exitSheetRoute(
      {
        canGoBack: navigation.canGoBack,
        // `router.back()`은 이 시트가 아니라 맨 위 화면을 닫는다
        back: navigation.goBack,
        replace: router.replace,
        // router.dismissTo는 시트가 focus면 함께 쓰는 화면을 마이 탭에 연다
        dismissTo: dismissToTab,
      },
      next,
      fallbackHref,
    );
  };

  // 닫힘 애니메이션을 기다리지 않고 알려, 같은 흐름이 방금 띄운 토스트가 닫히는 시트에 그려졌다 사라지지 않게 한다
  const close = (next: SheetRouteExit = BACK) => {
    pendingExitRef.current = next;
    isCloseRequestedRef.current = true;
    toastLayerClosing?.start();
    setVisibility((current) => (current === 'covered' ? current : 'closing'));
  };

  // 알림·위젯 링크가 시트 위에 화면을 쌓으면 iOS가 새 화면을 띄우려고 이 시트를 내린다. 그 사이 스택을 바꾸면 새 화면이
  // 뜨지 못하고 앱이 멈추므로, 돌아왔을 때 쓰던 시트를 다시 연다. 차단처럼 기다리던 일이 그 사이 끝나 닫기로 했으면 떠난다
  const handleReturn = useEffectEvent(() => {
    if (hasExitedRef.current) {
      return;
    }
    if (isCloseRequestedRef.current) {
      exit();
      return;
    }
    toastLayerClosing?.cancel();
    setVisibility('open');
  });

  useEffect(() => {
    if (visibility !== 'covered') {
      return;
    }
    // 구독이 붙기 전에 이미 돌아왔을 수도 있다
    if (navigation.isFocused()) {
      handleReturn();
      return;
    }
    return navigation.addListener('focus', () => handleReturn());
  }, [navigation, visibility]);

  const handleOpenChange = (nextIsOpen: boolean) => {
    if (nextIsOpen || hasExitedRef.current) {
      return;
    }
    if (navigation.isFocused()) {
      exit();
      return;
    }
    setVisibility('covered');
  };

  return { isOpen: visibility === 'open', close, exit, onOpenChange: handleOpenChange };
}
