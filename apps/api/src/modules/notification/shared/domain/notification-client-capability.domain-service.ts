import {
  isSemanticVersionAtLeast,
  NOTIFICATION_TYPE,
  type NotificationCategory,
  type NotificationType as WireNotificationType,
} from "@aido/api/vocabulary";

import type { NotificationType } from "./notification-type.constants.js";

/**
 * 앱 계약(@aido/api NOTIFICATION_TYPE)에 없는 서버 전용 타입과 앱에 보낼 타입. 저장·중복 방지·분석은
 * 서버 타입으로 하고, 푸시 type과 알림함은 모든 앱 버전이 아는 타입으로 보낸다(이동은 action url·navigation).
 */
const WIRE_NOTIFICATION_TYPE = {
  PREMIUM_TRIAL_ENDING: NOTIFICATION_TYPE.SYSTEM_NOTICE,
  PREMIUM_RENEWAL_UPCOMING: NOTIFICATION_TYPE.SYSTEM_NOTICE,
} as const satisfies Partial<Record<NotificationType, WireNotificationType>>;

/** 알림함 조회에서 계약 타입과 함께 고를 서버 전용 타입과 그 카테고리 */
const SERVER_ONLY_NOTIFICATIONS: readonly {
  readonly type: NotificationType;
  readonly category: Exclude<NotificationCategory, "ALL">;
}[] = [
  { type: "PREMIUM_TRIAL_ENDING", category: "NOTICE" },
  { type: "PREMIUM_RENEWAL_UPCOMING", category: "NOTICE" },
];

const SERVER_ONLY_NOTIFICATION_TYPES = SERVER_ONLY_NOTIFICATIONS.map(({ type }) => type);

/** 알림함 카테고리 필터가 고르는 앱 계약 타입. 앱의 분류 라벨과는 따로 서버가 정한다. */
const WIRE_TYPES_BY_CATEGORY = {
  NOTICE: [
    NOTIFICATION_TYPE.SYSTEM_NOTICE,
    NOTIFICATION_TYPE.ADMIN_BROADCAST,
    NOTIFICATION_TYPE.ADMIN_TARGETED,
    NOTIFICATION_TYPE.PREMIUM_GRANT_ENDING,
  ],
  TODO: [
    NOTIFICATION_TYPE.TODO_REMINDER,
    NOTIFICATION_TYPE.TODO_SHARED,
    NOTIFICATION_TYPE.DAILY_COMPLETE,
    NOTIFICATION_TYPE.MORNING_REMINDER,
    NOTIFICATION_TYPE.EVENING_REMINDER,
    NOTIFICATION_TYPE.WEEKLY_ACHIEVEMENT,
    NOTIFICATION_TYPE.WEEKLY_REPORT,
    NOTIFICATION_TYPE.MONTHLY_REPORT,
    NOTIFICATION_TYPE.AI_SUGGESTION,
    NOTIFICATION_TYPE.WINBACK,
    NOTIFICATION_TYPE.LUNCH_NUDGE,
    NOTIFICATION_TYPE.STREAK_AT_RISK,
    NOTIFICATION_TYPE.WEATHER_MORNING,
    NOTIFICATION_TYPE.WEATHER_EVENING,
    NOTIFICATION_TYPE.VOICE_NOTE_DIGEST_READY,
  ],
  SOCIAL: [
    NOTIFICATION_TYPE.FOLLOW_NEW,
    NOTIFICATION_TYPE.FOLLOW_ACCEPTED,
    NOTIFICATION_TYPE.NUDGE_RECEIVED,
    NOTIFICATION_TYPE.NUDGE_REPLIED,
    NOTIFICATION_TYPE.NUDGE_THANKED,
    NOTIFICATION_TYPE.CHEER_RECEIVED,
    NOTIFICATION_TYPE.FRIEND_COMPLETED,
    NOTIFICATION_TYPE.SOCIAL_DIGEST,
    NOTIFICATION_TYPE.NUDGE_SUGGEST,
    NOTIFICATION_TYPE.INVITE_JOINED,
    NOTIFICATION_TYPE.INVITE_REWARDED,
    NOTIFICATION_TYPE.INVITE_PROGRESS,
    NOTIFICATION_TYPE.INVITE_QUALIFY_REMINDER,
  ],
} as const satisfies Record<Exclude<NotificationCategory, "ALL">, readonly WireNotificationType[]>;

/** 카테고리 필터의 저장 타입. 앱 계약 타입 표에 서버 전용 타입을 더한다. */
export function notificationTypesOfCategory(
  category: Exclude<NotificationCategory, "ALL">,
): NotificationType[] {
  return [
    ...WIRE_TYPES_BY_CATEGORY[category],
    ...SERVER_ONLY_NOTIFICATIONS.filter((item) => item.category === category).map(
      ({ type }) => type,
    ),
  ];
}

function isWireNotificationType(type: NotificationType): type is WireNotificationType {
  return Object.hasOwn(NOTIFICATION_TYPE, type);
}

/** 푸시 data와 알림함 응답에 실을 타입 */
export function toWireNotificationType(type: NotificationType): WireNotificationType {
  return isWireNotificationType(type) ? type : WIRE_NOTIFICATION_TYPE[type];
}

/** 이 버전보다 낮은 앱은 해당 알림을 해석하지 못해 알림함과 푸시에서 뺀다. */
const NOTIFICATION_MIN_APP_VERSION = {
  NUDGE_REPLIED: "1.11.0",
  NUDGE_THANKED: "1.11.0",
  INVITE_JOINED: "1.13.0",
  INVITE_REWARDED: "1.13.0",
  INVITE_PROGRESS: "1.13.0",
  INVITE_QUALIFY_REMINDER: "1.13.0",
  PREMIUM_GRANT_ENDING: "1.13.0",
  VOICE_NOTE_DIGEST_READY: "2.0.0",
} as const satisfies Partial<Record<NotificationType, string>>;

type VersionGatedNotificationType = keyof typeof NOTIFICATION_MIN_APP_VERSION;
type NotificationMinAppVersion =
  (typeof NOTIFICATION_MIN_APP_VERSION)[VersionGatedNotificationType];

const MIN_APP_VERSIONS: ReadonlyMap<NotificationType, NotificationMinAppVersion> = new Map(
  Object.entries(NOTIFICATION_MIN_APP_VERSION).flatMap(([type, version]) =>
    isVersionGatedNotificationType(type) ? [[type, version] as const] : [],
  ),
);

// 높은 버전부터 비교해 앱이 지원하는 가장 높은 단계를 알림 수 캐시 범위로 쓴다
const GATE_VERSIONS: readonly NotificationMinAppVersion[] = [
  ...new Set(MIN_APP_VERSIONS.values()),
].toSorted((left, right) => (isSemanticVersionAtLeast(left, right) ? -1 : 1));

/**
 * 접미사 없는 캐시 key("all")를 쓰는 단계. 새 문턱을 더해도 옮기지 않는다. 배포 중 함께 켜진 옛 서버가 출시 앱의
 * 알림 수를 이 key로 지우므로, 옮기면 출시 앱의 안 읽은 수가 지워지지 않고 남는다.
 */
const UNSUFFIXED_SCOPE_VERSION = "1.13.0";

/** 앱이 지원하는 알림 버전 단계. 캐시 키에 들어가므로 기존 "legacy"·"all" 값을 유지한다. */
export type NotificationInboxScope =
  | "legacy"
  | "all"
  | `since-${Exclude<NotificationMinAppVersion, typeof UNSUFFIXED_SCOPE_VERSION>}`;

function isVersionGatedNotificationType(type: string): type is VersionGatedNotificationType {
  return Object.hasOwn(NOTIFICATION_MIN_APP_VERSION, type);
}

export function notificationMinAppVersion(type: NotificationType): string | null {
  return MIN_APP_VERSIONS.get(type) ?? null;
}

export function supportsNotificationType(
  type: NotificationType,
  appVersion: string | null | undefined,
): boolean {
  const minAppVersion = MIN_APP_VERSIONS.get(type);
  return minAppVersion == null || isSemanticVersionAtLeast(appVersion, minAppVersion);
}

/** 고양이 배지를 보여 주는 화면이 처음 나오는 앱 */
const CAT_BADGE_MIN_APP_VERSION = "2.0.0";

/** 버전을 알 수 없으면 배지 화면이 없는 오래된 앱으로 본다 */
export function supportsCatBadges(appVersion: string | null | undefined): boolean {
  return isSemanticVersionAtLeast(appVersion, CAT_BADGE_MIN_APP_VERSION);
}

function findSupportedGate(
  appVersion: string | null | undefined,
): NotificationMinAppVersion | undefined {
  return GATE_VERSIONS.find((version) => isSemanticVersionAtLeast(appVersion, version));
}

function toInboxScope(gate: NotificationMinAppVersion): NotificationInboxScope {
  return gate === UNSUFFIXED_SCOPE_VERSION ? "all" : `since-${gate}`;
}

export function resolveNotificationInboxScope(
  appVersion: string | null | undefined,
): NotificationInboxScope {
  const gate = findSupportedGate(appVersion);
  return gate == null ? "legacy" : toInboxScope(gate);
}

export function notificationInboxScopes(): readonly NotificationInboxScope[] {
  return ["legacy", ...GATE_VERSIONS.map(toInboxScope)];
}

export function visibleNotificationTypes(
  appVersion: string | null | undefined,
  types?: readonly NotificationType[],
): NotificationType[] | undefined {
  const [latestGate] = GATE_VERSIONS;
  if (findSupportedGate(appVersion) === latestGate) {
    return types ? [...types] : undefined;
  }
  return (types ?? [...Object.values(NOTIFICATION_TYPE), ...SERVER_ONLY_NOTIFICATION_TYPES]).filter(
    (type) => supportsNotificationType(type, appVersion),
  );
}
