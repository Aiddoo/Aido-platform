import { SECOND_MS } from '@src/shared/constants/time-units';

/** 마이 탭의 구독 관리 화면 */
export const SUBSCRIPTION_PATHNAME = '/settings/subscription';

export const APP_STORE_SUBSCRIPTIONS_URL = 'https://apps.apple.com/account/subscriptions';
export const PLAY_STORE_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions';
/** 웹훅이 서버에 도착·처리될 때까지 대기하는 시간 (ms) */
export const WEBHOOK_SYNC_DELAY_MS = 3 * SECOND_MS;

/** 결제 SDK 로그인·로그아웃과 그 뒤 속성 동기화가 멈춰도 다음 요청(로그아웃·다른 계정 로그인)과 결제를 막지 않게 끊는다. 토큰 발급과 같은 15초다 */
export const PURCHASES_SDK_CALL_TIMEOUT_MS = 15 * SECOND_MS;
