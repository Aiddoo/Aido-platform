import type { SpeechSegment } from '@aido/api/vocabulary';
import { type Instant } from '@src/shared/date/instant';
import { splitIntoSentences } from '@src/shared/domains/sentence.model';
import { clamp, isEqual, range } from 'es-toolkit';
import { z } from 'zod';

import {
  type VoiceNote,
  type VoiceNoteSentence,
  VoiceNotePolicy,
  voiceNoteSentenceSchema,
  createVoiceNote,
} from './voice-note.model';
import { getLowConfidenceWords, type VoiceTranscript } from './voice-transcript.model';

/** 자막 한 문장의 최대 글자 수. 문장부호가 없어도 문장이 끝없이 길어지지 않게 끊는다 */
const VOICE_NOTE_SENTENCE_MAX_LENGTH = 120;

// 아직 인식 중인 꼬리를 문장으로 나눈 것. 시작 시각은 그 문장을 처음 본 때다
const provisionalSentenceSchema = z.object({
  text: z.string(),
  startMs: z.int().nonnegative(),
});
type ProvisionalSentence = z.infer<typeof provisionalSentenceSchema>;

// Android는 문장마다 final, iOS는 interim이 쌓이다 final 하나라 꼬리도 문장으로 나눠 앱이 꺼져도 남긴다
const voiceNoteCaptionsSchema = z.object({
  sentences: z.array(voiceNoteSentenceSchema).readonly(),
  provisional: z.array(provisionalSentenceSchema).readonly(),
  // 중요 표시를 누른 시각(노트 시계)
  bookmarksMs: z.array(z.int().nonnegative()).readonly(),
});
export type VoiceNoteCaptions = z.infer<typeof voiceNoteCaptionsSchema>;

export interface CaptionResult {
  transcript: string;
  isFinal: boolean;
  segments: readonly SpeechSegment[];
}

interface CaptionClock {
  /** 지금 시각(노트 시계) */
  nowMs: number;
  /** 지금 인식 구간이 시작된 시각. `segments`의 시각은 구간 기준이라 더한다 */
  segmentStartMs: number;
}

// 이어 듣는 초안은 저장된 문장에서 시작하고, 중요 표시한 문장은 그 시작 시각에 깃발을 둔다
export function createVoiceNoteCaptions(
  sentences: readonly VoiceNoteSentence[] = [],
): VoiceNoteCaptions {
  return {
    sentences,
    provisional: [],
    bookmarksMs: sentences.filter(({ isBookmarked }) => isBookmarked).map(({ startMs }) => startMs),
  };
}

function splitIntoCaptionSentences(text: string): string[] {
  return splitIntoSentences(text, VOICE_NOTE_SENTENCE_MAX_LENGTH);
}

function removeSpaces(text: string) {
  return text.replaceAll(/\s/g, '');
}

interface CharacterRange {
  startCharacter: number;
  endCharacter: number;
}

// 공백을 뺀 글자 수로 센 자리. 인식기 조각과 문장은 띄어쓰기가 달라 공백을 빼야 맞는다
function withCharacterRange<TItem extends { text: string }>(
  items: readonly TItem[],
): (TItem & CharacterRange)[] {
  let endCharacter = 0;
  return items.map((item) => {
    const startCharacter = endCharacter;
    endCharacter += removeSpaces(item.text).length;
    return { ...item, startCharacter, endCharacter };
  });
}

function toTimedSentences(
  pieces: readonly string[],
  {
    fromMs,
    toMs,
    segments,
    segmentStartMs,
  }: {
    fromMs: number;
    toMs: number;
    segments: readonly SpeechSegment[];
    segmentStartMs: number;
  },
): VoiceNoteSentence[] {
  const locatedSegments = withCharacterRange(segments);
  const locatedPieces = withCharacterRange(pieces.map((text) => ({ text })));
  const characterCount = locatedPieces.at(-1)?.endCharacter ?? 0;

  const timedPieces = locatedPieces.map((piece) => {
    const segment =
      locatedSegments.find(({ endCharacter }) => piece.startCharacter < endCharacter) ??
      locatedSegments.at(-1);
    const startMs =
      segment == null
        ? fromMs +
          Math.round(((toMs - fromMs) * piece.startCharacter) / Math.max(characterCount, 1))
        : segmentStartMs + segment.startMs;
    return { ...piece, startMs };
  });

  return timedPieces.map((piece, index) => {
    const startMs = clamp(piece.startMs, 0, toMs);
    return {
      text: piece.text,
      startMs,
      endMs: Math.max(startMs, timedPieces[index + 1]?.startMs ?? toMs),
      isBookmarked: false,
      lowConfidenceWords: getLowConfidenceWords(
        locatedSegments.filter(
          ({ startCharacter }) =>
            piece.startCharacter <= startCharacter && startCharacter < piece.endCharacter,
        ),
      ),
    };
  });
}

/** 다시 쌓인 interim이 이전보다 이 비율 아래로 짧고 앞 글자가 달라야 재시작으로 본다 */
const INTERIM_RESTART_LENGTH_RATIO = 0.5;
const INTERIM_RESTART_PREFIX_LENGTH = 8;

// iOS는 긴 침묵 뒤에 interim을 처음부터 다시 쌓기도 한다. 이때 앞 글자를 잃지 않게 먼저 확정한다
function hasRestartedInterim(previous: readonly ProvisionalSentence[], next: string) {
  const previousText = previous.map(({ text }) => text).join(' ');
  return (
    previousText.length > 0 &&
    next.length < previousText.length * INTERIM_RESTART_LENGTH_RATIO &&
    !previousText.startsWith(next.slice(0, INTERIM_RESTART_PREFIX_LENGTH))
  );
}

function applyInterim(
  captions: VoiceNoteCaptions,
  transcript: string,
  nowMs: number,
): VoiceNoteCaptions {
  const base = hasRestartedInterim(captions.provisional, transcript)
    ? VoiceNoteCaptionsPolicy.commitProvisional(captions, nowMs)
    : captions;

  const pieces = splitIntoCaptionSentences(transcript);
  if (
    pieces.length === base.provisional.length &&
    pieces.every((text, index) => text === base.provisional[index]?.text)
  ) {
    return base;
  }
  return {
    ...base,
    provisional: pieces.map((text, index) => ({
      text,
      startMs: base.provisional[index]?.startMs ?? nowMs,
    })),
  };
}

// iOS 18은 멈출 때 마지막 말을 통째로 한 번 더 준다
function countRepeatedPieces(sentences: readonly VoiceNoteSentence[], pieces: readonly string[]) {
  const tail = sentences.slice(-pieces.length).map(({ text }) => removeSpaces(text));
  const heads = pieces.map(removeSpaces);

  return (
    range(Math.min(tail.length, heads.length), 0, -1).find((size) =>
      isEqual(tail.slice(-size), heads.slice(0, size)),
    ) ?? 0
  );
}

function applyFinal(
  captions: VoiceNoteCaptions,
  { transcript, segments }: CaptionResult,
  { nowMs, segmentStartMs }: CaptionClock,
): VoiceNoteCaptions {
  const pieces = splitIntoCaptionSentences(transcript);
  const fresh = pieces.slice(countRepeatedPieces(captions.sentences, pieces));

  return {
    ...captions,
    provisional: [],
    sentences: [
      ...captions.sentences,
      ...toTimedSentences(fresh, {
        fromMs: captions.provisional[0]?.startMs ?? nowMs,
        toMs: nowMs,
        segments,
        segmentStartMs,
      }),
    ],
  };
}

interface CreateTranscribedVoiceNoteInput {
  draftId: string;
  locale: VoiceNote['locale'];
  createdAt: Instant;
  transcript: VoiceTranscript;
  durationMs: number;
}

// 빠른 말하기에서 들은 글자로 초안을 만든다. 문장 시각은 모르므로 들은 시간에 글자 수만큼 나눈다
export function createTranscribedVoiceNote({
  draftId,
  locale,
  createdAt,
  transcript,
  durationMs,
}: CreateTranscribedVoiceNoteInput): VoiceNote {
  const pieces = [...transcript.sentences, transcript.interim].flatMap((text) =>
    splitIntoCaptionSentences(text),
  );

  return VoiceNotePolicy.withSentences(
    createVoiceNote({ draftId, locale, createdAt }),
    toTimedSentences(pieces, { fromMs: 0, toMs: durationMs, segments: [], segmentStartMs: 0 }),
    durationMs,
  );
}

export const VoiceNoteCaptionsPolicy = {
  commitProvisional(captions: VoiceNoteCaptions, nowMs: number): VoiceNoteCaptions {
    if (captions.provisional.length === 0) {
      return captions;
    }
    const committed = captions.provisional.map(({ text, startMs }, index) => ({
      text,
      startMs,
      endMs: Math.max(startMs, captions.provisional[index + 1]?.startMs ?? nowMs),
      isBookmarked: false,
      lowConfidenceWords: [],
    }));

    return { ...captions, sentences: [...captions.sentences, ...committed], provisional: [] };
  },

  applyCaptionResult(
    captions: VoiceNoteCaptions,
    result: CaptionResult,
    clock: CaptionClock,
  ): VoiceNoteCaptions {
    return result.isFinal
      ? applyFinal(captions, result, clock)
      : applyInterim(captions, result.transcript, clock.nowMs);
  },

  withBookmark(captions: VoiceNoteCaptions, nowMs: number): VoiceNoteCaptions {
    return { ...captions, bookmarksMs: [...captions.bookmarksMs, nowMs] };
  },

  // 저장·표시할 문장 전체. 깃발은 그 시각에 말하고 있던 문장(말이 없었으면 직전 문장)에 붙는다
  getCaptionSentences(captions: VoiceNoteCaptions, nowMs: number): VoiceNoteSentence[] {
    const { sentences } = this.commitProvisional(captions, nowMs);

    return sentences.map((sentence, index) => {
      const rangeStart = index === 0 ? Number.NEGATIVE_INFINITY : sentence.startMs;
      const nextStart = sentences[index + 1]?.startMs ?? Number.POSITIVE_INFINITY;
      const isBookmarked = captions.bookmarksMs.some((ms) => rangeStart <= ms && ms < nextStart);
      return sentence.isBookmarked === isBookmarked ? sentence : { ...sentence, isBookmarked };
    });
  },

  // 더 바뀌지 않을 문장. 아직 바뀔 수 있는 마지막 문장은 빼고, 남은 문장은 그 다음 문장이 시작할 때 끝난다
  getSettledSentences(captions: VoiceNoteCaptions): VoiceNoteSentence[] {
    const settling = captions.provisional.at(-1);

    return this.getCaptionSentences(
      { ...captions, provisional: captions.provisional.slice(0, -1) },
      settling?.startMs ?? 0,
    );
  },

  // 중요 표시한 문장 수. 같은 문장을 여러 번 눌러도 하나고, 아직 문장이 없으면 곧 나올 첫 문장 하나에 붙는다
  getMarkedSentenceCount(captions: VoiceNoteCaptions): number {
    if (captions.bookmarksMs.length <= 1) {
      return captions.bookmarksMs.length;
    }
    const sentences = this.getCaptionSentences(captions, 0);
    if (sentences.length === 0) {
      return Math.min(captions.bookmarksMs.length, 1);
    }

    return sentences.filter(({ isBookmarked }) => isBookmarked).length;
  },

  // 지울 때 물어봐야 할 글자가 있는지. 아직 확정되지 않은 꼬리도 들은 글자다
  hasCaptionText(captions: VoiceNoteCaptions): boolean {
    return captions.sentences.length > 0 || captions.provisional.length > 0;
  },

  getCaptionInterimText(captions: VoiceNoteCaptions): string {
    return captions.provisional.at(-1)?.text ?? '';
  },
};
