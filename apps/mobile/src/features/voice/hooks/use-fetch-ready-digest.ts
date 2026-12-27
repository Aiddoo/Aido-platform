import { useVoiceNoteDigestSession } from '@src/bootstrap/providers/di-context';
import { useEffect } from 'react';

import { useIsVoiceNoteDigestReady, useVoiceNoteDraftId } from './use-voice-note-params';

/** 정리가 끝났다는 알림으로 열었으면 다음 물음을 기다리지 않고 바로 결과를 가져온다. 이미 받은 녹음이면 아무 일도 없다 */
export function useFetchReadyDigest(accountId: string): void {
  const [draftId] = useVoiceNoteDraftId();
  const [isDigestReady] = useIsVoiceNoteDigestReady();
  const session = useVoiceNoteDigestSession();

  useEffect(() => {
    if (isDigestReady) {
      session.askAgain(accountId, draftId);
    }
  }, [accountId, draftId, isDigestReady, session]);
}
