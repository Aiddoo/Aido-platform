// 새로 수락한 친구는 목록 맨 뒤에 둔다
export function nextFriendSortOrder(maxSortOrder: number | null): number {
  return maxSortOrder == null ? 0 : maxSortOrder + 1;
}
