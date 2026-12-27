import { SECOND_MS } from '@src/shared/constants/time-units';

export const QUICK_CAPTURE_MAX_SECONDS = 90;

/** 듣기를 시작하라고 한 뒤 인식기가 이 안에 시작을 알리지 않으면 실패로 보고 글자를 들고 멈춘다 */
export const VOICE_PREPARING_TIMEOUT_MS = 10 * SECOND_MS;

/** 인식기가 stop 뒤에 end를 주지 않는 기기를 위한 안전 시간. 끝내기·이어 듣기·멈춤 복구가 함께 쓴다 */
export const RECOGNIZER_END_TIMEOUT_MS = 1_500;

export const AUTO_FINISH_SILENCE_MS = 2_500;

/** "장보기 하고…"처럼 이어질 말로 끝났으면 다음 말을 생각할 시간을 더 준다 */
export const UNFINISHED_SENTENCE_SILENCE_MS = 4 * SECOND_MS;

/** 말이 없으면 이만큼 뒤에 말할 거리를 보기로 보인다 */
export const LISTENING_EXAMPLE_DELAY_MS = 4 * SECOND_MS;

/** 한마디도 들리지 않으면 이만큼 뒤에 마이크를 끈다 */
export const NOTHING_HEARD_TIMEOUT_MS = 8 * SECOND_MS;

/** 서버가 아직 처리 중(AI_1314)이면 같은 키로 잠시 뒤 다시 묻는다. 차감은 한 번뿐이다 */
export const PLAN_IN_PROGRESS_RETRY = { maxCount: 3, delayMs: 2 * SECOND_MS } as const;

/** 휴대폰이 대신 읽을 수 있는 말은 이만큼만 AI를 기다린다. 평가 기록에서 가장 느린 답이 5초 남짓이었다 */
export const PHONE_READABLE_PLAN_TIMEOUT_MS = 10 * SECOND_MS;

/** 들은 말을 다시 열지 묻는 시간. 앱을 켜는 동안에도 흘러 되돌리기보다 길게 둔다 */
export const REOPEN_OFFER_MS = 10 * SECOND_MS;

/** 듣는 동안 들은 말을 기기에 쓰는 간격. 앱이 갑자기 꺼져도 이만큼만 잃는다 */
export const QUICK_VOICE_DRAFT_SAVE_INTERVAL_MS = SECOND_MS;

export const VOICE_CLOCK_TICK_MS = SECOND_MS;

/** Android 일부 인식기는 말이 끝나면 음량 이벤트를 보내지 않는다(QA 로그). 이만큼 끊기면 소리 없음으로 본다 */
export const VOICE_NO_VOLUME_GAP_MS = 300;

/** 고양이 버튼의 높이. 글자 크기와 상관없이 같다 */
export const QUICK_VOICE_BUTTON_HEIGHT = 84;
