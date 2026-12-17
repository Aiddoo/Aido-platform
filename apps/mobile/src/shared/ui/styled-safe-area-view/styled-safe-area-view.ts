import { type Edge, SafeAreaView } from 'react-native-safe-area-context';
import { withUniwind } from 'uniwind';

export const StyledSafeAreaView = withUniwind(SafeAreaView);

// iOS의 세로 스크롤은 automatic일 때 좌우 안전 영역도 내용에 더한다.
export const AUTOMATIC_SCROLL_EDGES: readonly Edge[] =
  process.env.EXPO_OS === 'ios' ? [] : ['left', 'right'];
