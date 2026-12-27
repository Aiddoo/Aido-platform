import {
  useHaptics,
  useVoiceNoteDigestSession,
  useVoiceNoteDraftRepository,
} from '@src/bootstrap/providers/di-context';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { isAiDataSharingConsentRequiredError } from '@src/features/identity/consent/domains/consent.error';
import { useAiDataSharingConsentGate } from '@src/features/identity/consent/hooks/use-ai-data-sharing-consent-gate';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import type { VoiceNoteDigestEvent } from '../services/voice-note-digest.session';

interface VoiceNoteDigestActions {
  /** 한도와 동의를 확인하고 정리를 맡긴다. 보낸 뒤의 상태는 녹음(`VoiceNotePolicy.getStatus`)이 든다 */
  digest: () => Promise<void>;
  /** 저장 공간이 없어 키를 남기지 못했다. 두 번 차감될 수 있어 보내지 않았다 */
  isUnsaved: boolean;
}

/** 정리하기를 누르는 화면이 쓴다. 요청은 앱에 하나인 세션이 들고 있어 화면을 닫아도 이어진다 */
export function useVoiceNoteDigest({
  accountId,
  draftId,
}: {
  accountId: string;
  draftId: string;
}): VoiceNoteDigestActions {
  const drafts = useVoiceNoteDraftRepository();
  const session = useVoiceNoteDigestSession();
  const haptics = useHaptics();
  const gate = useEntitlementGate('VOICE_NOTE', { surface: 'voice_note' });
  const aiConsent = useAiDataSharingConsentGate();
  const [isUnsaved, setIsUnsaved] = useState(false);
  const hasAskedConsentRef = useRef(false);

  const start = () => setIsUnsaved(!session.start(accountId, draftId));

  const digest = async () => {
    const note = drafts.find(accountId, draftId);
    if (note == null) {
      return;
    }
    // 이미 보낸 키는 앞선 요청의 결과를 다시 받는 것이라 차감이 없다. 횟수가 없어 멈춘 것만 다시 본다
    const isChargeable = note.digestRequest == null || note.digestRequest.failure === 'quota';
    if (isChargeable && gate.promptIfBlocked()) {
      return;
    }
    const { hasAgreed, wasAsked } = await aiConsent.requestAgreementIfNeeded();
    hasAskedConsentRef.current = wasAsked;
    if (hasAgreed) {
      start();
    }
  };

  /** 화면이 떠 있을 때만 시트로 묻는다. 닫은 뒤에 멈춘 까닭은 녹음에 남아 다시 열 때 보인다 */
  const promptForStopped = useEffectEvent(async (event: VoiceNoteDigestEvent) => {
    if (event.type !== 'stopped' || event.draftId !== draftId) {
      return;
    }
    haptics.notify('error');
    gate.promptIfBlockedError(event.error);
    // 다른 기기에서 동의를 거뒀으면 서버가 먼저 안다. 한 번 누른 동안 안내는 한 번만 띄운다
    if (isAiDataSharingConsentRequiredError(event.error) && !hasAskedConsentRef.current) {
      hasAskedConsentRef.current = true;
      if (await aiConsent.requestAgreement()) {
        start();
      }
    }
  });

  useEffect(() => session.subscribe((event) => promptForStopped(event)), [session]);

  return { digest, isUnsaved };
}
