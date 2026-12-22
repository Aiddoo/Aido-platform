import type { ScrollViewProps } from 'react-native';

/** 검색 중 첫 탭이 키보드를 내리는 데 먹히지 않게 하고, 끌면 키보드가 내려가 아래 결과까지 보인다 */
export const TODO_SEARCH_SCROLL_PROPS = {
  contentInsetAdjustmentBehavior: 'automatic',
  keyboardShouldPersistTaps: 'handled',
  keyboardDismissMode: 'on-drag',
} as const satisfies ScrollViewProps;

/** 빈 안내는 칸을 채워 가운데에 놓이므로 여백을 두지 않는다 */
export const TODO_SEARCH_EMPTY_CONTENT_STYLE = { flexGrow: 1 };
export const TODO_SEARCH_CONTENT_STYLE = { paddingHorizontal: 16, paddingVertical: 8 };
