import { isPlainObject } from 'es-toolkit';
import { useRootNavigationState } from 'expo-router';

import { findFocusedRoute } from './find-focused-route';

// useGlobalSearchParams에는 상세에서 피드로 돌아와도 상위 경로의 todoId가 남을 수 있다.
export function useFocusedRouteParams(): Readonly<Record<string, unknown>> {
  const params = findFocusedRoute(useRootNavigationState())?.params;
  return isPlainObject(params) ? params : {};
}
