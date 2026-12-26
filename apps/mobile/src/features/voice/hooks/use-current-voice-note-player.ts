import { useVoiceRecordingRepository } from '@src/bootstrap/providers/di-context';
import { getNowInstant } from '@src/shared/date/clock';
import { useOnScreenBlur } from '@src/shared/hooks/use-on-screen-blur';
import { noop } from 'es-toolkit';
import { useState } from 'react';

import { type VoiceNoteSound, VoiceNotePolicy } from '../domains/voice-note.model';
import { useCurrentVoiceNote } from './use-current-voice-note';
import { useHoldRecordings } from './use-hold-recordings';
import { useVoiceNotePlayer, type VoiceNotePlayer } from './use-voice-note-player';

interface CurrentVoiceNotePlayer {
  player: VoiceNotePlayer;
  sound: VoiceNoteSound;
}

/** 지금 화면의 녹음을 듣는다. 화면을 떠나면 멈추고, 듣는 동안에는 기한이 지난 소리도 지우지 않는다 */
export function useCurrentVoiceNotePlayer(accountId: string): CurrentVoiceNotePlayer {
  const note = useCurrentVoiceNote(accountId);
  const recordings = useVoiceRecordingRepository();
  const [parts] = useState(() =>
    note.recordings.flatMap(({ fileName, startMs }) => {
      const uri = recordings.findUri(accountId, fileName);
      return uri == null ? [] : [{ uri, startMs }];
    }),
  );
  const [openedAt] = useState(getNowInstant);
  const player = useVoiceNotePlayer({ parts, durationMs: note.durationMs });
  useHoldRecordings(note.draftId);

  useOnScreenBlur(() => {
    if (player.getPlayback().isPlaying) {
      // 화면을 떠나며 멈추는 일이라 실패해도 알릴 곳이 없다. 위치 이동 실패는 플레이어가 로그로 남긴다
      player.togglePlay().catch(noop);
    }
  });

  return {
    player,
    sound: VoiceNotePolicy.getSound(note, { hasFile: parts.length > 0, now: openedAt }),
  };
}
