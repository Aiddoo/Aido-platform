import type { InitialState } from 'expo-router/react-navigation';

type NavigationRoute = InitialState['routes'][number];

interface FindFocusedRouteOptions {
  isSkipped?: (route: NavigationRoute) => boolean;
}

// 시트를 건너뛰면 그 아래에 보이는 화면을 찾는다.
export function findFocusedRoute(
  state: InitialState | undefined,
  options: FindFocusedRouteOptions = {},
): NavigationRoute | undefined {
  if (state == null) {
    return undefined;
  }

  const index = state.index ?? 0;
  const { isSkipped } = options;
  const route =
    isSkipped == null
      ? state.routes[index]
      : state.routes.findLast((candidate, position) => position <= index && !isSkipped(candidate));

  return route?.state == null ? route : findFocusedRoute(route.state, options);
}
