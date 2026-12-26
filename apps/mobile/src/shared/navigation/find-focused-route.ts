/** 내비게이션 상태에서 화면을 찾을 때 보는 칸만 */
export interface NavigationStateTree {
  index?: number;
  routes: readonly { name: string; params?: object; state?: NavigationStateTree }[];
}

/** 안쪽 내비게이터까지 내려가 찾은 focus된 화면. expo-router/react-navigation의 findFocusedRoute는 deprecated라 같은 동작을 옮겨 둔다 */
export function findFocusedRoute(state: NavigationStateTree | undefined) {
  const route = state?.routes[state.index ?? 0];
  if (route?.state == null) {
    return route;
  }
  return findFocusedRoute(route.state);
}
