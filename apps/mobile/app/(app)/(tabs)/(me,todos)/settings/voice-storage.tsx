import { VoiceNoteList } from '@src/features/voice/components/voice-note-list';
import { useTranslation } from '@src/shared/i18n';
import { Box, QueryErrorBoundary } from '@src/shared/ui';
import { Stack } from 'expo-router';
import { Suspense } from 'react';

/** `/voice-notes`와 같은 목록이다. 펼친 화면에서 마이의 오른쪽 칸에 열리게 주소를 따로 둔다 */
export default function VoiceStorageScreen() {
  const { t } = useTranslation('settings');

  return (
    <Box flex={1} className="bg-background">
      <Stack.Screen options={{ title: t('titles.voiceStorage') }} />
      <QueryErrorBoundary fallback={VoiceNoteList.Error}>
        <Suspense fallback={<VoiceNoteList.Loading />}>
          <VoiceNoteList />
        </Suspense>
      </QueryErrorBoundary>
    </Box>
  );
}
