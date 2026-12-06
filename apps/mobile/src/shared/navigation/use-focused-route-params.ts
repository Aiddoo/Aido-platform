import { useRootNavigationState } from 'expo-router';

interface NavigationStateTree {
  index?: number;
  routes: readonly { params?: object; state?: NavigationStateTree }[];
}

/**
 * 지금 보이는 화면의 route가 받은 params(경로 조각과 query). 루트 훅이 화면의 `useLocalSearchParams`와 같은 route를 본다.
 * `useGlobalSearchParams`는 focus 경로 상위 route의 params까지 합친다. 상세·초대 환영을 anchor와 함께 열면 상위 route에
 * 그 경로 값(`todoId`·`friendId`)이 붙어, 피드로 돌아와도 남는다
 */
export function useFocusedRouteParams(): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    Object.entries(findFocusedRoute(useRootNavigationState())?.params ?? {}),
  );
}

// expo-router/react-navigation의 findFocusedRoute는 deprecated라 같은 동작을 옮겨 둔다
function findFocusedRoute(state: NavigationStateTree | undefined) {
  const route = state?.routes[state.index ?? 0];
  if (route?.state == null) {
    return route;
  }
  return findFocusedRoute(route.state);
}
