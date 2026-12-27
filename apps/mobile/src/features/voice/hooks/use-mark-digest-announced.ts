import { useVoiceNoteDraftRepository } from '@src/bootstrap/providers/di-context';

import { VoiceNotePolicy } from '../domains/voice-note.model';

/** 정리가 끝났거나 실패한 것을 사람이 보았다고 녹음에 적는다. 이미 적었거나 알릴 것이 없으면 쓰지 않는다 */
export function useMarkDigestAnnounced(accountId: string): (draftId: string) => void {
  const drafts = useVoiceNoteDraftRepository();

  return (draftId) => {
    const note = drafts.find(accountId, draftId);
    if (note != null && VoiceNotePolicy.findDigestNotice(note) != null) {
      drafts.save(accountId, VoiceNotePolicy.withDigestAnnounced(note));
    }
  };
}
