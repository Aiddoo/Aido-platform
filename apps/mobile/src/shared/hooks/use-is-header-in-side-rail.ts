import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IS_IPHONE } from '../infra/device/device-info';

/** 접었거나 가로로 펼친 iPhone Duo. iOS가 헤더 버튼을 옆 세로 레일로 옮겨, 헤더 바탕이 아니라 내용 위에 놓인다 */
export function useIsHeaderInSideRail(): boolean {
  const { left, right } = useSafeAreaInsets();

  return IS_IPHONE && 0 < left + right;
}
