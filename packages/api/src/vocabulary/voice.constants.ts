/** 빠른 계획 입력이 온 경로. 말은 기기가 글자로 바꿔 보내므로 서버에 오는 것은 언제나 글자다. */
export const QUICK_PLAN_SOURCES = ["VOICE", "TEXT"] as const;
export type QuickPlanSource = (typeof QUICK_PLAN_SOURCES)[number];

/** 계획을 만든 흐름. 적용 API 하나를 함께 쓴다. */
export const ACTION_PLAN_SOURCES = ["QUICK_VOICE", "QUICK_TEXT", "VOICE_NOTE", "MEMO"] as const;
export type ActionPlanSource = (typeof ACTION_PLAN_SOURCES)[number];

export const PLANNED_ACTION_TYPES = ["CREATE_TODO", "CREATE_MEMO"] as const;

/** AI_1315 details.reason */
export const ACTION_PLAN_REJECTION_REASONS = ["CATEGORY_NOT_OWNED"] as const;

export const IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";

/** 앱이 녹음을 기기에 두는 기간. 서버에는 녹음이 없다. */
export const VOICE_RECORDING_RETENTION_DAYS = 30;

/**
 * 서버가 계획 적용 기록을 두는 기간. 앱은 적용 요청(Idempotency-Key)을 녹음과 함께 두고 다시 보내므로
 * VOICE_RECORDING_RETENTION_DAYS보다 짧으면 재시도가 할 일을 두 번 만든다.
 */
export const PLAN_APPLICATION_RETENTION_DAYS = 30;

/** 앱이 기기에서 만든 녹음 id의 길이. 서버는 저장하지 않고 다 됐다는 알림에 되돌려 준다. */
export const VOICE_NOTE_ID_MAX_LENGTH = 64;

/** 서버가 정리 결과를 기억하는 시간. 앱은 이 안에서만 같은 키로 스스로 다시 묻는다. */
export const VOICE_DIGEST_REPLAY_HOURS = 24;

/** 앱 타이머가 멈춘 뒤 녹음을 마무리하는 시간과 기기 시계 차를 넉넉히 덮는 녹음 길이 허용 오차 */
export const VOICE_NOTE_DURATION_TOLERANCE_SECONDS = 30;

/** QuotaCharge·PlanApplication 키 열 길이와 같다. */
export const IDEMPOTENCY_KEY_MAX_LENGTH = 128;

/** 행동 key는 앱이 선택·편집 상태를 묶는 값이다. */
export const PLANNED_ACTION_KEY_MAX_LENGTH = 64;

/** 앱이 기기 음성 인식을 맡기는 언어. 서버에는 오지 않고 앱의 인식기 포트와 말로 메모 모델이 함께 쓴다. */
export const SPEECH_LOCALES = ["ko-KR", "en-US"] as const;

/** 기기 음성 인식기가 내는 오류 코드. 인식기 포트와 빠른 말하기 실패 이유가 같은 목록을 쓴다. */
export const SPEECH_ERROR_CODES = [
  "aborted",
  "audio-capture",
  "interrupted",
  "bad-grammar",
  "language-not-supported",
  "network",
  "no-speech",
  "not-allowed",
  "service-not-allowed",
  "busy",
  "client",
  "speech-timeout",
  "too-many-requests",
  "unknown",
] as const;

/** 인식기가 준 단어 구간. iOS·Android 14+ 기기 안 인식에서만 온다. */
export interface SpeechSegment {
  text: string;
  startMs: number;
  endMs: number;
  confidence: number;
}
