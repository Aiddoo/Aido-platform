import { isDeliverablePushPermission, PUSH_PERMISSION_STATUS } from '@aido/api/vocabulary';
import { DAY_MS } from '@src/shared/constants/time-units';
import type { DateKey } from '@src/shared/date/date-key';
import {
  diffMs,
  fromEpochMs,
  hasInstantPassed,
  type Instant,
  toEpochMs,
} from '@src/shared/date/instant';
import { match } from 'ts-pattern';
import { z } from 'zod';

/** 홈 알림 안내를 닫으면 이 날수 동안 다시 보이지 않는다 */
const PUSH_PROMPT_SNOOZE_DAYS = 14;
/** 첫 할 일을 적고 이 날수 안에만 알림 화면을 보여 준다. 그 뒤에는 할 일 시간을 정할 때 묻는다 */
const PUSH_ONBOARDING_WINDOW_DAYS = 1;

export const pushPermissionSchema = z.object({
  status: z.enum(PUSH_PERMISSION_STATUS),
  canAskAgain: z.boolean(),
});
export type PushPermission = z.infer<typeof pushPermissionSchema>;

/** 알림을 받으려면 사용자가 다음에 할 일. 코드에서 부르는 이름은 constants의 PUSH_PERMISSION_STEP */
export type PushPermissionStep =
  | 'ASK'
  | 'REQUEST_SYSTEM'
  | 'OPEN_SETTINGS'
  | 'ENABLE_IN_APP'
  | 'NONE';
type PushDeviceStep = Exclude<PushPermissionStep, 'ENABLE_IN_APP'>;
/** 할 일 알림이 지금 닿는가. blocked-by-device는 앱에서 켰는데 기기가 거절했다는 뜻이다 */
export type PushDeliveryStatus = 'receiving' | 'off' | 'blocked-by-device';
/** 알림 화면을 열 때인가. if-no-todo는 서버에 할 일이 하나도 없을 때만 연다는 뜻이다 */
export type PushOnboardingTiming = 'now' | 'if-no-todo' | 'not-now';

interface PushOnboardingContext {
  /** 이 기기에서 첫 할 일을 적은 때. 적은 기록이 없으면 null이다 */
  firstTodoCreatedAt: Instant | null;
  /** 알림 화면을 답 없이 닫은 때 */
  deferredAt: Instant | null;
  signedUpDate: DateKey;
  today: DateKey;
  now: Instant;
}

function isSettingsRequired(permission: PushPermission): boolean {
  return !PushPermissionPolicy.isPushDeliverable(permission) && !permission.canAskAgain;
}

/** 꺼짐 안내를 닫은 지 아직 정한 날수가 지나지 않았다 */
export function isPromptSnoozed(dismissedAt: Instant | null, now: Instant): boolean {
  if (dismissedAt == null) {
    return false;
  }
  return diffMs(now, dismissedAt) < PUSH_PROMPT_SNOOZE_DAYS * DAY_MS;
}

/** 첫 할 일 직후의 알림 화면을 보여 줄 수 있는 마지막 순간. 이 시각부터는 할 일 시간을 정할 때 묻는다 */
export function getOnboardingWindowEndsAt(firstTodoCreatedAt: Instant): Instant {
  return fromEpochMs(toEpochMs(firstTodoCreatedAt) + PUSH_ONBOARDING_WINDOW_DAYS * DAY_MS);
}

function isRightAfterFirstTodo(firstTodoCreatedAt: Instant, now: Instant): boolean {
  return (
    0 <= diffMs(now, firstTodoCreatedAt) &&
    !hasInstantPassed(getOnboardingWindowEndsAt(firstTodoCreatedAt), now)
  );
}

export const PushPermissionPolicy = {
  isPushDeliverable(permission: PushPermission): boolean {
    return isDeliverablePushPermission(permission.status);
  },

  isUndecided(permission: PushPermission): boolean {
    return permission.status === PUSH_PERMISSION_STATUS.NOT_DETERMINED;
  },

  canRequestSystemDialog(permission: PushPermission): boolean {
    return !this.isPushDeliverable(permission) && permission.canAskAgain;
  },

  /** 사용자가 거절해 알림이 오지 않는다. 아직 묻지 않은 권한은 거절이 아니다 */
  isDenied(permission: PushPermission): boolean {
    return !this.isPushDeliverable(permission) && !this.isUndecided(permission);
  },

  /** 첫 할 일을 적은 직후에 묻고, 적지 않고 떠난 사람에게는 다른 날 다시 왔을 때 묻는다. 답했거나 닫았으면 묻지 않는다 */
  getOnboardingTiming(
    permission: PushPermission,
    { firstTodoCreatedAt, deferredAt, signedUpDate, today, now }: PushOnboardingContext,
  ): PushOnboardingTiming {
    if (!this.isUndecided(permission) || deferredAt != null) {
      return 'not-now';
    }
    if (firstTodoCreatedAt != null) {
      return isRightAfterFirstTodo(firstTodoCreatedAt, now) ? 'now' : 'not-now';
    }
    return signedUpDate < today ? 'if-no-todo' : 'not-now';
  },

  /** OS가 허용했고 앱 푸시 설정도 켜져 있어야 할 일 알림이 닿는다 */
  canReceivePush(permission: PushPermission, { pushEnabled }: { pushEnabled: boolean }): boolean {
    return this.isPushDeliverable(permission) && pushEnabled;
  },

  /** 기기 권한만 본 다음 단계. 앱 안 푸시 설정은 보지 않는다 */
  getDeviceStep(permission: PushPermission): PushDeviceStep {
    return match(permission)
      .returnType<PushDeviceStep>()
      .when(
        (permission) => this.isPushDeliverable(permission),
        () => 'NONE',
      )
      .when(isSettingsRequired, () => 'OPEN_SETTINGS')
      .when(
        (permission) => this.isUndecided(permission),
        () => 'ASK',
      )
      .otherwise(() => 'REQUEST_SYSTEM');
  },

  /** 앱에서 켰는데 기기가 거절해 닿지 않으면 꺼짐과 구분하고, 아직 묻지 않은 기기는 꺼짐이다 */
  getDeliveryStatus(
    permission: PushPermission,
    { pushEnabled }: { pushEnabled: boolean },
  ): PushDeliveryStatus {
    if (!pushEnabled) {
      return 'off';
    }
    if (this.isPushDeliverable(permission)) {
      return 'receiving';
    }
    return this.isDenied(permission) ? 'blocked-by-device' : 'off';
  },

  /** 알림을 받으려면 사용자가 다음에 무엇을 해야 하는지 정한다. 문구·화면은 컴포넌트가 정한다 */
  getNextStep(
    permission: PushPermission,
    { pushEnabled }: { pushEnabled: boolean },
  ): PushPermissionStep {
    const deviceStep = this.getDeviceStep(permission);
    if (deviceStep === 'NONE' && !pushEnabled) {
      return 'ENABLE_IN_APP';
    }
    return deviceStep;
  },
};
