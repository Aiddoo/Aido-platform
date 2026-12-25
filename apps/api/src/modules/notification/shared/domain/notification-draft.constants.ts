import type { NotificationActionType } from "@aido/api/vocabulary";

import type { NotificationType } from "./notification-type.constants.js";

/** 알림 메타데이터 입력 (DB jsonb 컬럼에 저장) */
type NotificationMetadataInput = Record<string, unknown>;

export interface NotificationAction {
  type: NotificationActionType;
  /** BROWSER·WEBVIEW에는 꼭 있어야 한다 */
  url?: string;
}

export interface CreateNotificationData {
  userId: string;
  type: NotificationType;

  title: string;

  body: string;

  // 요청 언어로 다시 그릴 카피 키와 재료. 없으면 저장한 title·body를 그대로 보여 준다
  copyKey?: string;
  copyFacts?: Record<string, unknown>;

  /** 없으면 DEEP_LINK다. 열 화면은 앱이 정한다 */
  action?: NotificationAction;

  /** 발송 정책과 분석을 위한 알림 목적. 미지정 시 트랜잭션 알림입니다. */
  purpose?: "TRANSACTIONAL" | "SCHEDULED_SERVICE" | "ENGAGEMENT";

  /**
   * 사용자 푸시 수신 설정(pushEnabled·야간·설정 행 부재)을 무시하는 강제 발송.
   *
   * 관리자 공지(ADMIN_BROADCAST/ADMIN_TARGETED) 전용 발송 정책 필드로,
   * 배치 경로(publishBatch)에서만 적용되며 DB에는 저장되지 않는다.
   * 마케팅성 알림(ENGAGEMENT purpose·마케팅 타입)과 rate limit·푸시 토큰 부재는
   * 우회하지 않는다.
   */
  force?: boolean;

  /** 캠페인/카피 실험 추적 키 */
  campaignKey?: string | null;
  variantId?: string | null;

  /**
   * TODO_REMINDER의 회차(날짜 + 벽시계, 다시 알림은 누른 알림 id). 중복 방지 유니크 인덱스와 푸시 보관 시간에 쓰고
   * 응답·푸시에 싣지 않는다.
   */
  reminderOccurrenceKey?: string | null;

  todoId?: number | null;
  friendId?: string | null;
  nudgeId?: number | null;
  cheerId?: number | null;

  /** DB에 저장한다. 푸시에는 통째로 싣지 않고 routing에 쓰는 값만 꺼낸다 */
  metadata?: NotificationMetadataInput | null;

  /** 같은 날 같은 알림을 두 번 만들지 않게 하는 날짜 */
  notificationDate?: Temporal.PlainDate | null;
}
