import { SECOND_MS, SECONDS_PER_MINUTE } from '@src/shared/constants/time-units';

export const VOICE_NOTE_DRAFT_SAVE_DEBOUNCE_MS = 800;

/** 말이 끊이지 않아도 이 시간마다는 쓴다. 앱이 꺼져도 이만큼만 잃는다 */
export const VOICE_NOTE_DRAFT_SAVE_MAX_WAIT_MS = 5 * SECOND_MS;

export const VOICE_RECORDING_ROOT_DIRECTORY = 'voice-notes';

export const VOICE_RECORDING_EXTENSION = 'wav';

/** 인식기가 쓰는 소리(16kHz·16비트·한 채널) 1초의 크기 */
export const VOICE_RECORDING_BYTES_PER_SECOND = 32_000;

/** 소리만 겨우 들어가면 글자 초안을 쓸 자리가 없다. 소리의 이 배수만큼 비어 있어야 시작한다 */
export const VOICE_RECORDING_SPACE_MARGIN = 2;

/** 한 번의 길이에 끝이 없을 때 자리를 재는 길이 */
export const VOICE_RECORDING_UNLIMITED_SECONDS = 30 * SECONDS_PER_MINUTE;

/** 재생 위치를 화면에 알리는 간격. 파형 한 칸과 같다 */
export const VOICE_NOTE_POSITION_INTERVAL_MS = 100;

export const WAVEFORM_BAR = {
  width: 3,
  gap: 2.4,
  intervalMs: VOICE_NOTE_POSITION_INTERVAL_MS,
  minHeightRatio: 0.08,
  /** 칸이 캔버스 높이에서 차지하는 최대 비율 */
  verticalShare: 0.8,
} as const;

/** 끝낸 뒤 인식기가 녹음 파일을 다 쓸 때까지 화면이 기다리는 시간. 넘기면 글자만 먼저 넘긴다 */
export const VOICE_RECORDING_SAVE_WAIT_MS = 3 * SECOND_MS;

/** 화면이 내려간 뒤에도 늦은 녹음 파일을 받아 초안에 더하는 시간 */
export const VOICE_RECORDING_LATE_WAIT_MS = 30 * SECOND_MS;
