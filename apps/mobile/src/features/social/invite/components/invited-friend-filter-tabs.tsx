import { useTranslation } from '@src/shared/i18n';
import { PillTabList, PillTabTrigger, ViewTabs } from '@src/shared/ui';
import { useSuspenseInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { Tabs } from 'heroui-native';

import { useInvitedFriendsView } from '../hooks/use-invite-params';
import {
  selectWaitingCount,
  useGetInviteQueryOptions,
  useGetInvitedFriendCountInfiniteQueryOptions,
} from '../queries/invite.queries';
import { invitedFriendsViewSchema } from '../schemas/invite-params.schema';

/** 나눌 친구가 없으면 여백까지 사라지게 여백도 탭이 갖는다. 전체 수는 전체 목록 첫 페이지, 기다리는 수는 초대 요약에서 읽는다(목록은 걸러서 세면 페이지마다 달라진다) */
export function InvitedFriendFilterTabs() {
  const { t } = useTranslation('invite');
  const [view, setView] = useInvitedFriendsView();
  const { data: waitingCount } = useSuspenseQuery({
    ...useGetInviteQueryOptions(),
    select: selectWaitingCount,
  });
  const { data: totalCount } = useSuspenseInfiniteQuery(
    useGetInvitedFriendCountInfiniteQueryOptions(),
  );

  // 나눌 친구가 없으면 0만 적힌 탭 대신 빈 안내만 보인다
  if (totalCount === 0) {
    return null;
  }

  return (
    <ViewTabs
      schema={invitedFriendsViewSchema}
      value={view}
      onValueChange={setView}
      className="py-2"
    >
      <PillTabList>
        <PillTabTrigger value="all" count={totalCount} testID="invitees-tab-all">
          {t('friendList.tab.all')}
        </PillTabTrigger>
        <PillTabTrigger value="waiting" count={waitingCount} testID="invitees-tab-waiting">
          {t('friendList.tab.waiting')}
        </PillTabTrigger>
      </PillTabList>
    </ViewTabs>
  );
}

/** 수를 받지 못해도 탭은 그대로 바꿀 수 있게 수 없는 라벨로 그린다 */
function InvitedFriendFilterTabsError() {
  const { t } = useTranslation('invite');
  const [view, setView] = useInvitedFriendsView();

  return (
    <ViewTabs
      schema={invitedFriendsViewSchema}
      value={view}
      onValueChange={setView}
      className="py-2"
    >
      <PillTabList>
        <PillTabTrigger value="all" testID="invitees-tab-all">
          {t('friendList.tab.all')}
        </PillTabTrigger>
        <PillTabTrigger value="waiting" testID="invitees-tab-waiting">
          {t('friendList.tab.waiting')}
        </PillTabTrigger>
      </PillTabList>
    </ViewTabs>
  );
}
InvitedFriendFilterTabs.Error = InvitedFriendFilterTabsError;

/** 숫자를 받기 전에도 같은 탭 모양·선택을 두고 라벨 자리만 비워 둔다 */
function InvitedFriendFilterTabsLoading() {
  const [view] = useInvitedFriendsView();

  return (
    <Tabs value={view} onValueChange={noop} className="py-2" accessibilityState={{ busy: true }}>
      <PillTabList>
        <PillTabTrigger.Loading value="all" className="w-12" />
        <PillTabTrigger.Loading value="waiting" className="w-20" />
      </PillTabList>
    </Tabs>
  );
}
InvitedFriendFilterTabs.Loading = InvitedFriendFilterTabsLoading;
