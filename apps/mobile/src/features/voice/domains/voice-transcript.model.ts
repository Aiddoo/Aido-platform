import type { SpeechSegment } from '@aido/api/vocabulary';
import { compact } from 'es-toolkit';
import { z } from 'zod';

const LOW_CONFIDENCE_THRESHOLD = 0.5;

// Android는 문장마다 final, iOS는 interim이 쌓이다 끝에 final 하나. interim은 꼬리를 바꾸고 final은 문장으로 확정한다
export const voiceTranscriptSchema = z.object({
  sentences: z.array(z.string().min(1)),
  interim: z.string(),
});
export type VoiceTranscript = z.infer<typeof voiceTranscriptSchema>;

const speechResultSchema = z.object({
  transcript: z.string(),
  isFinal: z.boolean(),
});
export type SpeechResult = z.infer<typeof speechResultSchema>;

// 빈 받아쓰기에서 시작하고 이어 받는 곳(노트 복원·예시 화면)은 일부 값만 넘긴다
export function createVoiceTranscript(overrides: Partial<VoiceTranscript> = {}): VoiceTranscript {
  return { sentences: [], interim: '', ...overrides };
}

// 신뢰도를 주지 않는 기기는 0 이하(Android -1, iOS 중간 결과 0)라 고르지 않는다
export function getLowConfidenceWords(segments: readonly SpeechSegment[]): string[] {
  return compact(
    segments
      .filter(({ confidence }) => 0 < confidence && confidence < LOW_CONFIDENCE_THRESHOLD)
      .map(({ text }) => text.trim()),
  );
}

/** 공백뿐인 결과는 말이 아니다. 침묵 판단과 멈춤 감시는 말이 든 결과만 글자로 센다 */
export function isSpokenText(text: string): boolean {
  return text.trim().length > 0;
}

// 글자가 그대로면 같은 객체다. 인식기는 같은 조각을 되풀이해 준다
function withInterim(transcript: VoiceTranscript, interim: string): VoiceTranscript {
  return transcript.interim === interim ? transcript : { ...transcript, interim };
}

export const VoiceTranscriptPolicy = {
  appendFinalResult(transcript: VoiceTranscript, text: string): VoiceTranscript {
    const sentence = text.trim();
    if (sentence.length === 0) {
      return withInterim(transcript, '');
    }
    if (transcript.sentences.at(-1) === sentence) {
      return withInterim(transcript, '');
    }
    return { sentences: [...transcript.sentences, sentence], interim: '' };
  },

  applyResult(transcript: VoiceTranscript, result: SpeechResult): VoiceTranscript {
    return result.isFinal
      ? this.appendFinalResult(transcript, result.transcript)
      : withInterim(transcript, result.transcript.trim());
  },

  getFinalText(transcript: VoiceTranscript): string {
    return transcript.sentences.join(' ');
  },

  getTranscriptText(transcript: VoiceTranscript): string {
    return compact([this.getFinalText(transcript), transcript.interim]).join(' ');
  },

  isTranscriptEmpty(transcript: VoiceTranscript): boolean {
    return this.getTranscriptText(transcript).length === 0;
  },

  // 친 글자는 지우지 않는다. 들은 글자가 칸에 이미 있으면 그대로, 이어 말해 늘었으면 늘어난 글자로 바꾼다
  mergeHeardTextIntoTitle(transcript: VoiceTranscript, title: string): string {
    const typed = title.trim();
    const heard = this.getTranscriptText(transcript).trim();
    if (heard.length === 0 || typed.includes(heard)) {
      return title;
    }
    if (heard.startsWith(typed)) {
      return heard;
    }
    return `${typed} ${heard}`;
  },

  withInterimFinalized(transcript: VoiceTranscript): VoiceTranscript {
    return this.appendFinalResult(transcript, transcript.interim);
  },
};
