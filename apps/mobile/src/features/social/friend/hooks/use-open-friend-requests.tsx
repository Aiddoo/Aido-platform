import { useOpenSheet } from '@src/shared/ui';
import { useRouter } from 'expo-router';

import { FriendRequestBottomSheet } from '../components/friend-request-bottom-sheet';

/** 받은 친구 요청에 답하는 시트를 연다. 한 쪽에 다 담기지 않으면 친구 화면의 받은 요청으로 간다 */
export function useOpenFriendRequests() {
  const openSheet = useOpenSheet();
  const router = useRouter();

  return async () => {
    const choice = await openSheet<'all'>((close) => (
      <FriendRequestBottomSheet onFinish={() => close()} onSeeAll={() => close('all')} />
    ));

    if (choice === 'all') {
      router.push({ pathname: '/friends', params: { view: 'receiver' } });
    }
  };
}
