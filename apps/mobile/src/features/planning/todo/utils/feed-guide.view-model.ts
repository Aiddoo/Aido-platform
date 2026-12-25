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

/** 목록 아래에 띄우는 안내. 앞에 적은 것이 먼저다 */
const BOTTOM_FEED_GUIDES = [
  'memoExport',
  'pushPermission',
  'todoImport',
  'invite',
  'whatsNew',
] as const;
export type BottomFeedGuide = (typeof BOTTOM_FEED_GUIDES)[number];

/** 목록 아래에도 하나만 띄운다. 앞 차례를 아직 정하지 못했으면(null) 뒤의 안내를 먼저 그렸다 바꾸지 않게 비워 둔다 */
export function getBottomFeedGuide(
  isOffered: Record<BottomFeedGuide, boolean | null>,
): BottomFeedGuide | null {
  const first = BOTTOM_FEED_GUIDES.find((guide) => isOffered[guide] !== false);
  return first != null && isOffered[first] === true ? first : null;
}
