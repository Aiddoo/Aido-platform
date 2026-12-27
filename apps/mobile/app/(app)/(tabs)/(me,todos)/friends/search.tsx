import { FriendSearchList } from '@src/features/social/friend/components/friend-search-list';
import { useFriendLimitInvite } from '@src/features/social/invite/hooks/use-friend-limit-invite';
import { useSearchQuery } from '@src/shared/hooks/use-search-query';
import { useTranslation } from '@src/shared/i18n';
import { QueryErrorBoundary, ScreenSearchInput } from '@src/shared/ui';
import { Stack } from 'expo-router';

export default function SearchFriendScreen() {
  const { t } = useTranslation('friend');
  const { query, settledQuery, changeQuery } = useSearchQuery();
  const openFriendLimitInvite = useFriendLimitInvite();

  return (
    <>
      <Stack.Screen options={{ title: t('search.title') }} />

      <ScreenSearchInput
        value={query}
        onChange={changeQuery}
        placeholder={t('search.placeholder')}
      />

      <QueryErrorBoundary resetKeys={[query.trim()]} fallback={FriendSearchList.Error}>
        <FriendSearchList
          query={query}
          settledQuery={settledQuery}
          renderAction={(user) => (
            <FriendSearchList.Action user={user} onFriendLimitInvite={openFriendLimitInvite} />
          )}
        />
      </QueryErrorBoundary>
    </>
  );
}
