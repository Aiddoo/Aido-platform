/** 목록 위에 띄우는 안내 */
export type TopFeedGuide = 'carryOver' | 'activation';

interface TopFeedGuideCandidates {
  hasCarryOverTodos: boolean;
  isActivationVisible: boolean;
}

/** 목록 위에는 하나만 띄운다. 어제 남은 할 일이 먼저다 */
export function getTopFeedGuide({
  hasCarryOverTodos,
  isActivationVisible,
}: TopFeedGuideCandidates): TopFeedGuide | null {
  if (hasCarryOverTodos) {
    return 'carryOver';
  }
  return isActivationVisible ? 'activation' : null;
}
