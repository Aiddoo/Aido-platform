import {
  useVoiceNoteDigestSession,
  useVoiceNoteDraftRepository,
} from '@src/bootstrap/providers/di-context';
import type { NotificationTarget } from '@src/features/notification/domains/notification.model';
import {
  type PushNotification,
  PushNotificationPolicy,
} from '@src/features/notification/domains/push-notification.model';
import { useMarkAsReadMutationOptions } from '@src/features/notification/queries/notification.mutations';
import { useMutation } from '@tanstack/react-query';

interface VoiceNotePush {
  /** 이 휴대폰에 있는 녹음이면 앱이 스스로 말하므로 배너를 띄우지 않는다 */
  isShownInApp: (target: NotificationTarget) => boolean;
  onReceived: (notification: PushNotification) => void;
}

/** 앱을 보는 동안 온 "정리가 끝났어요" 푸시. 결과를 바로 가져오고 알림은 읽은 것으로 둔다 */
export function useVoiceNotePush(accountId: string | null): VoiceNotePush {
  const drafts = useVoiceNoteDraftRepository();
  const session = useVoiceNoteDigestSession();
  const { mutate: markAsRead } = useMutation(useMarkAsReadMutationOptions());

  const isShownInApp = (target: NotificationTarget) => {
    if (target.kind !== 'VOICE_NOTE' || accountId == null) {
      return false;
    }
    const note = drafts.find(accountId, target.noteId);
    return note != null;
  };

  const handleReceived = (notification: PushNotification) => {
    const { target } = notification;
    if (target.kind !== 'VOICE_NOTE' || accountId == null || !isShownInApp(target)) {
      return;
    }
    session.askAgain(accountId, target.noteId);
    if (PushNotificationPolicy.hasServerRecord(notification)) {
      markAsRead(notification.notificationId);
    }
  };

  return { isShownInApp, onReceived: handleReceived };
}
