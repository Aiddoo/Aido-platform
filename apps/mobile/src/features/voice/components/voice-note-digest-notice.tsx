import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useIsAppInBackground } from '@src/shared/hooks/use-is-app-in-background';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { HStack, useActionToastDurationMs } from '@src/shared/ui';
import { useRouter } from 'expo-router';
import { useEffect, useEffectEvent } from 'react';

import { VoiceNotePolicy } from '../domains/voice-note.model';
import { useMarkDigestAnnounced } from '../hooks/use-mark-digest-announced';
import { useVoiceNotes } from '../hooks/use-voice-notes';
import { QuickVoiceBubble } from './quick-voice-bubble';

/** 다른 화면에 있는 동안 녹음 정리가 끝났거나 실패했으면 고양이가 한 번 말한다. 여럿이면 하나씩이다 */
export function VoiceNoteDigestNotice() {
  const { t } = useTranslation('voiceNote');
  const router = useRouter();
  const accountId = useSuspenseMyAccountId();
  const [notes] = useVoiceNotes(accountId);
  const markAnnounced = useMarkDigestAnnounced(accountId);

  const note = notes.find((candidate) => VoiceNotePolicy.findDigestNotice(candidate) != null);
  const outcome = note == null ? null : VoiceNotePolicy.findDigestNotice(note);

  useNoticeTimeout({ noticeId: note?.draftId ?? null, onTimeout: markAnnounced });
  const openNote = useSingleTap((draftId: string) => {
    markAnnounced(draftId);
    router.push({ pathname: '/voice-notes/[draftId]', params: { draftId } });
  });

  if (note == null || outcome == null) {
    return null;
  }

  return (
    <QuickVoiceBubble testID="voice-note-digest-notice">
      <HStack gap={12} align="center">
        <QuickVoiceBubble.Message className="flex-1">
          {t(`digest.notice.${outcome}`)}
        </QuickVoiceBubble.Message>
        <QuickVoiceBubble.Action onPress={() => openNote(note.draftId)}>
          {t('digest.notice.open')}
        </QuickVoiceBubble.Action>
      </HStack>
    </QuickVoiceBubble>
  );
}

interface UseNoticeTimeoutOptions {
  noticeId: string | null;
  onTimeout: (noticeId: string) => void;
}

/** 말풍선을 보이는 시간. 앱 뒤에 있는 동안은 세지 않고, 고양이가 가려져 말풍선이 내려가면 다음에 처음부터 센다 */
function useNoticeTimeout({ noticeId, onTimeout }: UseNoticeTimeoutOptions) {
  const isAppInBackground = useIsAppInBackground();
  const durationMs = useActionToastDurationMs();
  const handleTimeout = useEffectEvent(onTimeout);

  useEffect(() => {
    if (noticeId == null || isAppInBackground) {
      return;
    }
    const timer = setTimeout(() => handleTimeout(noticeId), durationMs);

    return () => clearTimeout(timer);
  }, [noticeId, isAppInBackground, durationMs]);
}
