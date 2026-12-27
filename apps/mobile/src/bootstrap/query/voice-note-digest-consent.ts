import { ConsentPolicy } from '@src/features/identity/consent/domains/consent.model';
import {
  getCachedConsent,
  subscribeConsent,
} from '@src/features/identity/consent/queries/consent-cache';
import type { VoiceNoteDigestConsent } from '@src/features/voice/services/voice-note-digest.session';
import type { QueryClient } from '@tanstack/react-query';

export function createVoiceNoteDigestConsent(queryClient: QueryClient): VoiceNoteDigestConsent {
  return {
    isWithdrawn: () => {
      const consent = getCachedConsent(queryClient);
      return consent != null && !ConsentPolicy.hasAgreedToAiDataSharing(consent);
    },
    subscribe: (listener) => subscribeConsent(queryClient, listener),
  };
}
