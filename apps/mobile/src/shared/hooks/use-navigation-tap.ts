import { throttle } from 'es-toolkit';
import { NavigationRouteContext } from 'expo-router/react-navigation';
import { use, useLayoutEffect, useRef, useState } from 'react';

import { TAP_GUARD_MS } from './use-single-tap';

type Guard = (tap: () => void) => void;

/** 화면마다 하나인 가드. 화면이 사라지면 함께 사라진다 */
const guardByScreen = new WeakMap<object, Guard>();

function createGuard(): Guard {
  return throttle((tap: () => void) => tap(), TAP_GUARD_MS, { edges: ['leading'] });
}

function getScreenGuard(screen: object): Guard {
  const guard = guardByScreen.get(screen) ?? createGuard();
  guardByScreen.set(screen, guard);
  return guard;
}

/** 다른 화면을 여는 누름. 목록의 두 줄처럼 다른 부품을 잇달아 눌러도 한 화면에서는 처음 하나만 연다 */
export function useNavigationTap<TapArguments extends unknown[]>(
  onTap: (...tapArguments: TapArguments) => void,
): (...tapArguments: TapArguments) => void {
  const route = use(NavigationRouteContext);
  // 화면 밖(시트·토스트)에서 부르면 함께 쓸 화면이 없어 부른 곳마다 따로 막는다
  const [ownGuard] = useState(createGuard);
  const onTapRef = useRef(onTap);

  useLayoutEffect(() => {
    onTapRef.current = onTap;
  });

  return (...tapArguments: TapArguments) => {
    const guard = route == null ? ownGuard : getScreenGuard(route);
    guard(() => onTapRef.current(...tapArguments));
  };
}
