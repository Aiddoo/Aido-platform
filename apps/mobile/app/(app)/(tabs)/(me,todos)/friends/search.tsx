import { FriendSearchList } from '@src/features/social/friend/components/friend-search-list';
import { useSearchQuery } from '@src/shared/hooks/use-search-query';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  QueryErrorBoundary,
  ReadableContent,
  ScreenSearchInput,
  StyledSafeAreaView,
} from '@src/shared/ui';
import { Stack } from 'expo-router';

export default function FriendSearchScreen() {
  const { t } = useTranslation('friend');
  const { query, settledQuery, changeQuery } = useSearchQuery();

  return (
    <StyledSafeAreaView className="flex-1 bg-background" edges={['left', 'right']}>
      <Stack.Screen options={{ title: t('search.title') }} />

      <ReadableContent flex={1}>
        <ScreenSearchInput
          value={query}
          onChange={changeQuery}
          placeholder={t('search.placeholder')}
        />

        <Box flex={1} className="px-4">
          <QueryErrorBoundary resetKeys={[query.trim()]} fallback={FriendSearchList.Error}>
            <FriendSearchList query={query} settledQuery={settledQuery} />
          </QueryErrorBoundary>
        </Box>
      </ReadableContent>
    </StyledSafeAreaView>
  );
}
