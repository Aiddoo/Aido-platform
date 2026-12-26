import type { SpeechSegment } from '@aido/api/vocabulary';
import { findPastedTodoTitles } from '@src/features/planning/todo/domains/pasted-todo-titles.model';
import {
  readScheduleGaps,
  type TitleReadingMoment,
} from '@src/features/planning/todo/domains/title-schedule.model';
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

/** 들은 말이 할 일 하나인지. `unreadable-date`는 하나지만 언제인지를 휴대폰이 읽지 못했다 */
export type QuickPlanKind = 'empty' | 'single' | 'multiple' | 'unreadable-date';

const ENGLISH_JOIN = /[a-z0-9□](?:,|\sand|\s(?:and\s)?then)\s/iu;
/** "쉬고 싶은", "읽고 있는", "보고 자료"는 할 일 둘을 잇지 않는다 */
const KOREAN_GO_JOIN = /([가-힣]+고),?\s(?!싶|있|자료|회의|서류)/gu;
/** "갔다가 장보기", "청소한 다음", "내일 치과, 모레 미용실". "바다가 보이는"은 아니다 */
const KOREAN_JOIN = /[갔왔했렀렸났봤]다가\s|한 다음|하고 나서|그다음|[가-힣□],\s/u;
/** "빨래하기 장보기"처럼 잇는 말 없이 늘어놓은 할 일. "운동하기 전에 물 마시기"는 하나다 */
const KOREAN_LISTED_JOIN =
  /(?:하|가|오|사|보내|만들|마시|먹|읽|쓰|치우|버리|맡기|찾|받)기\s(?!전|위|좋|쉬|어려|힘|싫|편|때문|연습|숙제|모임|수업|대회|목록)[가-힣\d□][가-힣\d□\s]*기$/u;
/** "광고 시안 보내기"의 "광고"처럼 이음말이 아니라 이름인 말 */
const NOUNS_ENDING_IN_GO = [
  '광고',
  '창고',
  '재고',
  '신고',
  '참고',
  '최고',
  '중고',
  '원고',
  '냉장고',
  '로고',
  '금고',
  '경고',
  '망고',
];
/** "강아지 데리고 병원 가기", "버스 타고 출근", "커피 말고 차 사기"는 할 일 하나를 꾸민다 */
const MANNERS_ENDING_IN_GO = ['데리고', '모시고', '가지고', '갖고', '들고', '타고', '입고', '말고'];
/** "고맙다고 전화하기", "오라고 말하기"는 전하는 말이다 */
const QUOTED_WORD = /[다라냐]고$/u;
/** "엄마하고 통화하기"의 "하고"는 함께하는 사람을 잇는다 */
const PERSON_WITH_HAGO =
  /(?:님|씨|친구|엄마|아빠|언니|오빠|누나|형|동생|남편|아내|와이프|가족|부모|할머니|할아버지|이모|삼촌|동료|팀)하고$/u;

function isJoiningGoWord(word: string): boolean {
  const isPartOfOneTodo =
    [...NOUNS_ENDING_IN_GO, ...MANNERS_ENDING_IN_GO].some((ending) => word.endsWith(ending)) ||
    QUOTED_WORD.test(word) ||
    PERSON_WITH_HAGO.test(word);
  return !isPartOfOneTodo;
}

function isSpokenAsSeveral(text: string): boolean {
  return (
    [ENGLISH_JOIN, KOREAN_JOIN, KOREAN_LISTED_JOIN].some((join) => join.test(text)) ||
    [...text.matchAll(KOREAN_GO_JOIN)].some(([, word = '']) => isJoiningGoWord(word))
  );
}

/** "치과 가고"처럼 이어지는 말로 끝났다. 할 일이 더 온다 */
const UNFINISHED_ENDING = /(?:고|다가|(?:^|\s)(?:그다음|and|then|or))[,.]?$/iu;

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

  withInterimFinalized(transcript: VoiceTranscript): VoiceTranscript {
    return this.appendFinalResult(transcript, transcript.interim);
  },

  /** 애매하면 하나로 보지 않는다. 조용히 잘못 적는 것보다 한 번 묻는 편이 낫다 */
  getQuickPlanKind(transcript: VoiceTranscript, moment: TitleReadingMoment): QuickPlanKind {
    const text = this.getTranscriptText(transcript).trim();
    if (text === '') {
      return 'empty';
    }
    const { hasUnreadDate, hasSeparateSchedules, textWithoutSchedule } = readScheduleGaps(
      text,
      moment,
    );
    if (
      findPastedTodoTitles(text) != null ||
      hasSeparateSchedules ||
      isSpokenAsSeveral(textWithoutSchedule)
    ) {
      return 'multiple';
    }
    return hasUnreadDate ? 'unreadable-date' : 'single';
  },

  /** 말을 잇다 숨을 고르는 중이다. 말이 끝났을 때보다 더 기다린다 */
  endsMidSentence(transcript: VoiceTranscript): boolean {
    return UNFINISHED_ENDING.test(this.getTranscriptText(transcript).trim());
  },
};
