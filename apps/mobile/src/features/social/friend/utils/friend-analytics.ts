import type { AppEventParams } from '@src/shared/analytics/schemas/analytics-event.schema';

type FriendSearchLengthBucket = AppEventParams<'friend_search_submitted'>['query_length_bucket'];

export function toFriendSearchLengthBucket(query: string): FriendSearchLengthBucket {
  const length = [...query.trim()].length;
  if (length <= 3) {
    return '2_3';
  }
  if (length <= 7) {
    return '4_7';
  }
  return '8_plus';
}
