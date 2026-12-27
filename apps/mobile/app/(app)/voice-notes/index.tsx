import { VoiceNoteList } from '@src/features/voice/components/voice-note-list';
import { Box, QueryErrorBoundary } from '@src/shared/ui';
import { Suspense } from 'react';

export default function VoiceNoteListScreen() {
  return (
    <Box flex={1} className="bg-background">
      <QueryErrorBoundary fallback={VoiceNoteList.Error}>
        <Suspense fallback={<VoiceNoteList.Loading />}>
          <VoiceNoteList />
        </Suspense>
      </QueryErrorBoundary>
    </Box>
  );
}
