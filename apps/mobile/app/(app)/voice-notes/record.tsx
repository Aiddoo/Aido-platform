import { VoiceNoteRecorder } from '@src/features/voice/components/voice-note-recorder/voice-note-recorder';
import { useKeepScreenAwake } from '@src/shared/infra/keep-awake/use-keep-screen-awake';
import { Box, QueryErrorBoundary } from '@src/shared/ui';
import { Suspense } from 'react';

export default function VoiceNoteRecordScreen() {
  useKeepScreenAwake();

  return (
    <Box className="flex-1 bg-background">
      <QueryErrorBoundary fallback={VoiceNoteRecorder.Error}>
        <Suspense fallback={<VoiceNoteRecorder.Loading />}>
          <VoiceNoteRecorder />
        </Suspense>
      </QueryErrorBoundary>
    </Box>
  );
}
