import { FriendSearchList } from '@src/features/social/friend/components/friend-search-list';
import { useFriendLimitInvite } from '@src/features/social/invite/hooks/use-friend-limit-invite';
import { useSearchQuery } from '@src/shared/hooks/use-search-query';
import { useTranslation } from '@src/shared/i18n';
import { Box, QueryErrorBoundary, ScreenSearchInput } from '@src/shared/ui';
import { Stack } from 'expo-router';

export default function FriendSearchScreen() {
  const { t } = useTranslation('friend');
  const { query, settledQuery, changeQuery } = useSearchQuery();
  const openInvite = useFriendLimitInvite();

  return (
    <>
      <Stack.Screen options={{ title: t('search.title') }} />

      <ScreenSearchInput
        value={query}
        onChange={changeQuery}
        placeholder={t('search.placeholder')}
      />

      <Box flex={1} className="px-4">
        <QueryErrorBoundary resetKeys={[query.trim()]} fallback={FriendSearchList.Error}>
          <FriendSearchList query={query} settledQuery={settledQuery} onInvite={openInvite} />
        </QueryErrorBoundary>
      </Box>
    </>
  );
}
