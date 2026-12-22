import type { ScrollViewProps } from 'react-native';

/** 네이티브 헤더 밑에 깔린 내용이 가려지지 않게 모든 상태가 같은 inset을 받고, 검색 중 첫 탭이 키보드를 내리는 데 먹히지 않게 한다 */
export const TODO_SEARCH_SCROLL_PROPS = {
  contentInsetAdjustmentBehavior: 'automatic',
  keyboardShouldPersistTaps: 'handled',
  keyboardDismissMode: 'on-drag',
  automaticallyAdjustKeyboardInsets: true,
  contentContainerStyle: { flexGrow: 1, paddingHorizontal: 16, paddingVertical: 8 },
} as const satisfies ScrollViewProps;
