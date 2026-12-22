import CheckIcon from '@assets/toolbar-icons/check.png';
import EditIcon from '@assets/toolbar-icons/edit.png';
import SearchIcon from '@assets/toolbar-icons/search.png';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Stack, useRouter } from 'expo-router';

import { useFriendListIsEditing, useFriendListView } from '../hooks/use-friend-list-params';
import { useGetHasFriendsInfiniteQueryOptions } from '../queries/friend.queries';
import { FRIEND_LIST_VIEW } from '../schemas/friend-params.schema';

const SEARCH_ICON = process.env.EXPO_OS === 'ios' ? 'magnifyingglass' : SearchIcon;
/** iOS는 글자 버튼(편집/완료), Android 툴바는 글자를 그리지 않아 아이콘을 쓴다. */
const EDIT_ICON = process.env.EXPO_OS === 'ios' ? undefined : EditIcon;
const DONE_ICON = process.env.EXPO_OS === 'ios' ? undefined : CheckIcon;

/** 친구 화면 헤더의 검색과 편집. 편집은 지울 친구가 있는 친구 탭에서만 보인다 */
export function FriendListToolbar() {
  const { t } = useTranslation(['friend', 'common']);
  const router = useRouter();
  const pushOnce = useSingleTap(router.push);
  const [view] = useFriendListView();
  const [isEditing, setIsEditing] = useFriendListIsEditing();
  const { data: hasFriends = false } = useInfiniteQuery(useGetHasFriendsInfiniteQueryOptions());

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        icon={SEARCH_ICON}
        accessibilityLabel={t('search.title')}
        onPress={() => pushOnce('/friends/search')}
      >
        {t('search.title')}
      </Stack.Toolbar.Button>
      <Stack.Toolbar.Button
        // 마지막 친구를 지운 뒤에도 편집을 끝낼 수 있어야 한다
        hidden={view !== FRIEND_LIST_VIEW.friends || (!hasFriends && !isEditing)}
        icon={isEditing ? DONE_ICON : EDIT_ICON}
        accessibilityLabel={isEditing ? t('common:actions.done') : t('list.edit')}
        onPress={() => setIsEditing(!isEditing)}
      >
        {isEditing ? t('common:actions.done') : t('list.edit')}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}
