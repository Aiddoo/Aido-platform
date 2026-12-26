/** 내비게이션 상태에서 화면을 찾을 때 보는 칸만 */
export interface NavigationStateTree {
  index?: number;
  routes: readonly { name: string; params?: object; state?: NavigationStateTree }[];
}

type NavigationRoute = NavigationStateTree['routes'][number];

interface FindFocusedRouteOptions {
  /** 건너뛸 화면. 시트처럼 위에 얹힌 화면을 건너뛰면 그 밑에 보이는 화면을 찾는다 */
  isSkipped?: (route: NavigationRoute) => boolean;
}

/** 안쪽 내비게이터까지 내려가 찾은 focus된 화면. expo-router/react-navigation의 findFocusedRoute는 deprecated라 같은 동작을 옮겨 둔다 */
export function findFocusedRoute(
  state: NavigationStateTree | undefined,
  options: FindFocusedRouteOptions = {},
): NavigationRoute | undefined {
  const { isSkipped = () => false } = options;
  const route = state?.routes
    .slice(0, (state.index ?? 0) + 1)
    .findLast((candidate) => !isSkipped(candidate));
  if (route?.state == null) {
    return route;
  }
  return findFocusedRoute(route.state, options);
}
