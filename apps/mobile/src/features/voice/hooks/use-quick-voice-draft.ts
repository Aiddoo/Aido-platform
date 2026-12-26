import { useQuickVoiceDraftService, useSignOutEpoch } from '@src/bootstrap/providers/di-context';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { getNowInstant } from '@src/shared/date/clock';
import { useEffect, useRef, useState } from 'react';

import {
  createQuickVoiceDraft,
  type QuickVoiceDraft,
  QuickVoiceDraftPolicy,
} from '../domains/quick-voice-draft.model';
import { useOnMicrophoneLeave } from './use-on-microphone-leave';
import { useRecognitionLanguage } from './use-recognition-language';

export interface QuickVoiceDraftStore {
  /** 지금 이어 가는 말의 기록. 새로 듣기 시작해도 첫 말이 들릴 때까지는 앞 기록이다 */
  find: () => QuickVoiceDraft | null;
  startNew: () => void;
  /** 조각 글자가 올 때마다 부른다. 저장은 간격을 두고 모아서 한다 */
  keepHeard: (text: string) => void;
  /** 다 들었다. 모으던 글자를 바로 저장한다 */
  finishHeard: (text: string) => QuickVoiceDraft;
  /** 앱을 꺼도 남게 저장했을 때만 true다 */
  update: (transition: (draft: QuickVoiceDraft) => QuickVoiceDraft) => boolean;
  /** 앱을 껐다 켜기 전에 한 말. 다시 열어 볼지 한 번만 권한다 */
  findOffer: () => QuickVoiceDraft | null;
  /** 권한 것을 지나쳤다. 기록은 하루 동안 남는다 */
  passOffer: () => void;
  /** 들은 말이 할 일이나 녹음이 됐다 */
  discard: () => void;
}

/**
 * 말한 뒤 할 일이 될 때까지의 기록 하나를 들고 기기에 남긴다. 조각 글자마다 저장소를 읽지 않게 메모리에 둔다.
 * 로그아웃했거나 새 화면이 다른 말을 남겼으면 늦게 온 답으로 그 기록을 되살리거나 덮지 않는다
 */
export function useQuickVoiceDraft(): QuickVoiceDraftStore {
  const service = useQuickVoiceDraftService();
  const signOutEpoch = useSignOutEpoch();
  const accountId = useMyAccountId();
  const [locale] = useRecognitionLanguage();
  const [startedEpoch] = useState(() => signOutEpoch.current());
  const currentRef = useRef<QuickVoiceDraft | null>(null);
  const isStartingNewRef = useRef(false);

  // 앱이 뒤로 가거나 화면이 내려가면 타이머를 기다리지 않고 마지막 글자까지 쓴다
  useOnMicrophoneLeave(service.flush);
  useEffect(() => service.flush, [service]);

  const findOwnerId = () => (signOutEpoch.current() === startedEpoch ? accountId : null);

  const isOwnRecord = (ownerId: string, draft: QuickVoiceDraft) => {
    const stored = service.find(ownerId);
    return stored == null || stored.spokenAt === draft.spokenAt;
  };

  const hear = (text: string): QuickVoiceDraft => {
    const previous = isStartingNewRef.current ? null : currentRef.current;
    isStartingNewRef.current = false;
    const draft =
      previous == null
        ? createQuickVoiceDraft({ text, locale, spokenAt: getNowInstant() })
        : QuickVoiceDraftPolicy.withText(previous, text);
    currentRef.current = draft;
    return draft;
  };

  return {
    find: () => currentRef.current,
    startNew: () => {
      service.flush();
      isStartingNewRef.current = true;
    },
    keepHeard: (text) => {
      const draft = hear(text);
      const ownerId = findOwnerId();
      if (ownerId != null) {
        service.scheduleSave(ownerId, draft);
      }
    },
    finishHeard: (text) => {
      const draft = hear(text);
      const ownerId = findOwnerId();
      if (ownerId != null) {
        service.save(ownerId, draft);
      }
      return draft;
    },
    update: (transition) => {
      if (currentRef.current == null) {
        return false;
      }
      const draft = transition(currentRef.current);
      currentRef.current = draft;
      const ownerId = findOwnerId();
      return (
        ownerId != null && isOwnRecord(ownerId, draft) && service.save(ownerId, draft) === 'saved'
      );
    },
    findOffer: () => {
      const ownerId = findOwnerId();
      currentRef.current = ownerId == null ? null : service.findOffer(ownerId);
      return currentRef.current;
    },
    passOffer: () => {
      if (currentRef.current != null) {
        service.passOffer(currentRef.current);
      }
      currentRef.current = null;
    },
    discard: () => {
      const ownerId = findOwnerId();
      if (ownerId != null && currentRef.current != null) {
        if (isOwnRecord(ownerId, currentRef.current)) {
          service.remove(ownerId);
        }
      }
      currentRef.current = null;
    },
  };
}
