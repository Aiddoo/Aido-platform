import { useIdGenerator, useVoiceNoteDraftRepository } from '@src/bootstrap/providers/di-context';
import type { SpeechLocale } from '@src/core/ports/speech-recognizer';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { getNowInstant } from '@src/shared/date/clock';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { isEqual } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { useRef } from 'react';

import { createTranscribedVoiceNote } from '../domains/voice-note-captions.model';
import type { VoiceNote } from '../domains/voice-note.model';
import { type VoiceTranscript, VoiceTranscriptPolicy } from '../domains/voice-transcript.model';
import { useStartVoiceNote } from './use-start-voice-note';

interface ContinueAsVoiceNoteOptions {
  locale: SpeechLocale;
  /** 빠른 말하기가 지금까지 들은 글자와 길이 */
  heard: { transcript: VoiceTranscript; elapsedMs: number };
  /** 한도와 마이크를 통과해 녹음 화면으로 넘기기 직전. 들은 글자를 녹음 초안에 쓰지 못했으면 `isTextKept`가 false다 */
  onHandOff: (result: { isTextKept: boolean }) => void;
}

/**
 * 들은 글자를 기기 초안에 먼저 저장하고 녹음 화면에서 이어 듣는다. 들은 말이 없으면 새 녹음을 연다.
 * 한도나 권한에 막혀 넘어가지 못했으면 `isHandedOff`가 false이고, 글자는 "정리 전" 녹음으로 남는다
 */
export function useContinueAsVoiceNote() {
  const idGenerator = useIdGenerator();
  const voiceNoteDraftRepository = useVoiceNoteDraftRepository();
  const startVoiceNote = useStartVoiceNote();
  const router = useRouter();
  const pushRecordScreen = useSingleTap(router.push);
  const accountId = useMyAccountId();

  // 막힌 뒤 같은 말로 다시 누르면 같은 녹음에 쓴다. 그 사이 말이 바뀌었으면 앞의 말을 덮지 않는다
  const keptNoteRef = useRef<VoiceNote | null>(null);

  const keepHeardText = (
    myAccountId: string,
    { locale, heard }: Pick<ContinueAsVoiceNoteOptions, 'locale' | 'heard'>,
  ): { draftId: string | undefined; isTextKept: boolean } => {
    const note = createTranscribedVoiceNote({
      draftId: idGenerator.create(),
      locale,
      createdAt: getNowInstant(),
      transcript: heard.transcript,
      durationMs: heard.elapsedMs,
    });
    if (note.sentences.length === 0) {
      return { draftId: undefined, isTextKept: true };
    }
    const kept = keptNoteRef.current;
    if (kept != null && isEqual(kept.sentences, note.sentences)) {
      return { draftId: kept.draftId, isTextKept: true };
    }
    const isTextKept = voiceNoteDraftRepository.save(myAccountId, note) !== 'failed';
    keptNoteRef.current = isTextKept ? note : null;
    return { draftId: note.draftId, isTextKept };
  };

  const continueAsVoiceNote = async (
    myAccountId: string,
    { onHandOff, ...spoken }: ContinueAsVoiceNoteOptions,
  ) => {
    const { draftId, isTextKept } = keepHeardText(myAccountId, spoken);
    const entry = VoiceTranscriptPolicy.isTranscriptEmpty(spoken.heard.transcript)
      ? 'feed_voice_button'
      : 'quick_voice_upgrade';
    let isHandedOff = false;

    await startVoiceNote({
      entry,
      onReadyToRecord: () => {
        isHandedOff = true;
        onHandOff({ isTextKept });
        pushRecordScreen({ pathname: '/voice-notes/record', params: { draftId, entry } });
      },
    });
    return { isHandedOff };
  };

  // 이어 갈 계정을 모르면 글자를 저장할 곳이 없어 넘기지 않는다. 부르는 쪽은 들은 글자로 정리한다
  return accountId == null
    ? null
    : (options: ContinueAsVoiceNoteOptions) => continueAsVoiceNote(accountId, options);
}
