import { LANDING_ORIGIN } from '@src/shared/constants/landing-origin';
import type { ResolvedLanguage } from '@src/shared/preferences/language.preference';

/** 장면이 화면에 자리 잡은 뒤 예시 대본을 시작한다 */
export const DEMO_SCRIPT_START_DELAY_MS = 400;

/** 지난 업데이트 전체(고친 점 포함)는 앱에 묶지 않고 랜딩 패치 노트로 연다 */
export const PATCH_NOTES_URL = {
  ko: `${LANDING_ORIGIN}/ko/patch-notes`,
  en: `${LANDING_ORIGIN}/en/patch-notes`,
} as const satisfies Record<ResolvedLanguage, string>;
