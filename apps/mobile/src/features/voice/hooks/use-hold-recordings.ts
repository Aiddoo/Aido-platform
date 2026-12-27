import { useVoiceNoteStorageService } from '@src/bootstrap/providers/di-context';
import { useEffect } from 'react';

/** 이 화면이 떠 있는 동안 기한이 지난 소리를 지우지 않게 쥔다. 재생하거나 이어 녹음하던 파일이 사라지지 않는다 */
export function useHoldRecordings(draftId: string) {
  const storage = useVoiceNoteStorageService();

  useEffect(() => storage.holdRecordings(draftId), [storage, draftId]);
}
