import type { ConfigType } from "@nestjs/config";
import { and, eq, exists, gt, gte, inArray, isNull, lt, not, or, sql, type SQL } from "drizzle-orm";
import { QueryBuilder, type AnyPgColumn } from "drizzle-orm/pg-core";

import { userDeliveryPreference } from "#api/modules/identity/user-preferences/identity-user-preferences-persistence.public";
import type { userRecipients } from "#api/modules/identity/users/identity-users-persistence.public";
import { retentionExperimentAssignment } from "#api/platform/database/schema/index";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { RecipientPage } from "#api/shared/application/recipient-page";

import type { notificationRetentionAssignmentsConfig } from "../../../retention-assignments/notification-retention-assignments.config.js";
import type { LastUseRange } from "../../domain/recipient-activity.domain-service.js";

// 리마인더 조회 reader들이 함께 쓰는 SQL 조각이다

export type SchedulerRetentionSettings = Pick<
  ConfigType<typeof notificationRetentionAssignmentsConfig>,
  "onboardingV2"
>;

export function userInTimezones(userIdColumn: AnyPgColumn, timezones: readonly string[]): SQL {
  const preference = userDeliveryPreference();
  return inArray(
    userIdColumn,
    new QueryBuilder()
      .select({ userId: preference.userId })
      .from(preference)
      .where(inArray(preference.timezone, [...timezones])),
  );
}

// 이 조건은 같은 칸의 오름차순 정렬·page.limit과 함께 쓴다
export function afterRecipient(userIdColumn: AnyPgColumn, page: RecipientPage): SQL | undefined {
  return page.afterUserId == null ? undefined : gt(userIdColumn, page.afterUserId.value);
}

/** 마지막 활동이 범위 안인 사람. 앱을 연 적이 없으면 가입한 때로 본다(recipientActivityStatusOf와 같은 규칙) */
export function lastUsedWithin(
  recipients: ReturnType<typeof userRecipients>,
  { since, until }: LastUseRange,
): SQL | undefined {
  const { lastActiveAt, createdAt } = recipients;
  return or(
    and(gte(lastActiveAt, since), lt(lastActiveAt, until)),
    and(isNull(lastActiveAt), gte(createdAt, since), lt(createdAt, until)),
  );
}

/** kill switch가 켜진 동안 최근 TREATMENT만 legacy engagement에서 제외한다. */
export function recentTreatmentExclusion(
  retention: SchedulerRetentionSettings,
  clock: Pick<ClockPort, "now">,
  userIdColumn: AnyPgColumn,
): SQL | undefined {
  if (!retention.onboardingV2.enabled) {
    return undefined;
  }
  return not(
    exists(
      new QueryBuilder()
        .select({ one: sql`1` })
        .from(retentionExperimentAssignment)
        .where(
          and(
            eq(retentionExperimentAssignment.userId, userIdColumn),
            eq(retentionExperimentAssignment.experimentKey, "onboarding_v2_d7"),
            eq(retentionExperimentAssignment.variant, "TREATMENT"),
            gte(retentionExperimentAssignment.startedAt, clock.now().subtract({ hours: 8 * 24 })),
          ),
        ),
    ),
  );
}
