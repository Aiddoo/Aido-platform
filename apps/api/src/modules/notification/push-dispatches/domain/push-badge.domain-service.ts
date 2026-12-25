import { isSemanticVersionAtLeast } from "@aido/api/vocabulary";
import { uniq } from "es-toolkit";

import {
  type NotificationInboxScope,
  resolveNotificationInboxScope,
  visibleNotificationTypes,
} from "../../shared/domain/notification-client-capability.domain-service.js";
import type { NotificationType } from "../../shared/domain/notification-type.constants.js";

/**
 * 이 버전부터 앱이 안 읽은 수를 받을 때마다 같은 수여도 아이콘 배지를 다시 쓴다. 그 전 앱은 수가 바뀔 때만 써서
 * 다른 기기에서 읽은 뒤 서버가 실은 배지가 남는다. 기기가 보고하는 버전은 네이티브 버전이라 OTA로 오르지 않아,
 * 1.16.0 다음 앱 버전(1.17.0)부터 싣는다
 */
const PUSH_BADGE_MIN_APP_VERSION = "1.17.0";

export interface PushBadgeDevice {
  readonly userId: string;
  readonly appVersion: string | null;
}

/** 같은 알림 종류를 보는 기기의 주인들. 안 읽은 수를 이 묶음마다 한 번에 센다. */
export interface PushBadgeAudience {
  readonly scope: NotificationInboxScope;
  readonly userIds: readonly string[];
  /** 이 기기들이 보는 알림 종류. 모든 종류를 보면 undefined */
  readonly types: readonly NotificationType[] | undefined;
}

/** 알림함 단계마다 사람별 안 읽은 수. 안 읽은 알림이 없는 사람은 없다. */
export type PushBadgeCounts = ReadonlyMap<NotificationInboxScope, ReadonlyMap<string, number>>;

export function carriesUnreadBadge(appVersion: string | null): boolean {
  return isSemanticVersionAtLeast(appVersion, PUSH_BADGE_MIN_APP_VERSION);
}

/** 배지를 싣는 기기를 알림함 단계로 묶는다. 한 사람의 옛 앱과 새 앱은 보는 알림이 달라 따로 센다. */
export function groupPushBadgeAudiences(devices: readonly PushBadgeDevice[]): PushBadgeAudience[] {
  const devicesByScope = Map.groupBy(
    devices.filter(({ appVersion }) => carriesUnreadBadge(appVersion)),
    ({ appVersion }) => resolveNotificationInboxScope(appVersion),
  );
  return [...devicesByScope].map(([scope, members]) => ({
    scope,
    userIds: uniq(members.map(({ userId }) => userId)),
    types: visibleNotificationTypes(members[0]?.appVersion),
  }));
}

// 기기에 실을 아이콘 배지. 배지를 다시 맞추지 못하는 앱에는 싣지 않는다(null)
export function pushBadgeFor(
  { userId, appVersion }: PushBadgeDevice,
  counts: PushBadgeCounts,
): number | null {
  if (!carriesUnreadBadge(appVersion)) {
    return null;
  }
  return counts.get(resolveNotificationInboxScope(appVersion))?.get(userId) ?? 0;
}
