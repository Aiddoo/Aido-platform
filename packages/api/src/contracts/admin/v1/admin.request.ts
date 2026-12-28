import { z } from "zod";

import { calendarDaysBetween } from "../../../common/datetime.js";
import { entityIdSchema } from "../../../common/entity-id.js";
import { notificationActionSchema } from "../../../common/notification-value.js";
import {
  ADMIN_NOTIFICATION_LIMITS,
  BROADCAST_TARGET_FILTER,
} from "../../../vocabulary/admin.constants.js";
import { NOTIFICATION_PURPOSES } from "../../../vocabulary/notification.constants.js";

const MAX_GROWTH_QUERY_DAYS = 90;

export const growthSummaryQuerySchema = z
  .object({
    cohortFrom: z.iso
      .date()
      .optional()
      .meta({ description: "가입 cohort 시작 현지 날짜 (YYYY-MM-DD)" }),
    cohortTo: z.iso
      .date()
      .optional()
      .meta({ description: "가입 cohort 종료 현지 날짜 (YYYY-MM-DD)" }),
  })
  .check(({ value: data, issues }) => {
    if (Boolean(data.cohortFrom) !== Boolean(data.cohortTo)) {
      issues.push({
        code: "custom",
        input: data,
        path: data.cohortFrom ? ["cohortTo"] : ["cohortFrom"],
        message: "cohort 시작일과 종료일을 함께 입력해주세요",
      });
      return;
    }

    if (!data.cohortFrom || !data.cohortTo) {
      return;
    }

    const inclusiveDays = calendarDaysBetween(data.cohortFrom, data.cohortTo) + 1;
    if (inclusiveDays < 1) {
      issues.push({
        code: "custom",
        input: data,
        path: ["cohortTo"],
        message: "cohort 종료일은 시작일보다 빠를 수 없습니다",
      });
      return;
    }

    if (inclusiveDays > MAX_GROWTH_QUERY_DAYS) {
      issues.push({
        code: "custom",
        input: data,
        path: ["cohortTo"],
        message: `조회 기간은 최대 ${MAX_GROWTH_QUERY_DAYS}일입니다`,
      });
    }
  })
  .meta({ description: "관리자 성장 지표 요약 조회" });

const adminNotificationPurposeSchema = z
  .enum(NOTIFICATION_PURPOSES)
  .extract(["TRANSACTIONAL", "ENGAGEMENT"])
  .default("TRANSACTIONAL")
  .meta({
    description:
      "광고성 알림은 ENGAGEMENT로 지정합니다. 강제 발송을 요청해도 수신 동의와 야간 제한을 따릅니다.",
  });

export const broadcastNotificationSchema = z
  .object({
    title: z
      .string()
      .min(1, "제목을 입력해주세요")
      .max(
        ADMIN_NOTIFICATION_LIMITS.TITLE_MAX_LENGTH,
        `제목은 ${ADMIN_NOTIFICATION_LIMITS.TITLE_MAX_LENGTH}자 이하로 입력해주세요`,
      )
      .meta({ description: "알림 제목" }),
    body: z
      .string()
      .min(1, "내용을 입력해주세요")
      .max(
        ADMIN_NOTIFICATION_LIMITS.BODY_MAX_LENGTH,
        `내용은 ${ADMIN_NOTIFICATION_LIMITS.BODY_MAX_LENGTH}자 이하로 입력해주세요`,
      )
      .meta({ description: "알림 내용" }),
    purpose: adminNotificationPurposeSchema,
    targetFilter: z.enum(BROADCAST_TARGET_FILTER).default(BROADCAST_TARGET_FILTER.ALL).meta({
      description:
        "알림 대상 필터 (ALL: 전체, WITH_PUSH_TOKEN: 푸시 토큰 보유, ACTIVE_LAST_7_DAYS: 7일 내 활동, ACTIVE_LAST_30_DAYS: 30일 내 활동, SUBSCRIBERS: 유료 구독)",
    }),
    action: notificationActionSchema.optional().meta({
      description:
        "알림 클릭 시 액션 (BROWSER: 외부 브라우저, WEBVIEW: 인앱, DEEP_LINK: 내부 라우팅, NONE: 액션 없음)",
    }),
    force: z.boolean().default(false).meta({
      description:
        "중요한 거래성 공지에 한해 푸시 수신 설정을 무시합니다. 광고성 공지에는 적용되지 않습니다.",
    }),
  })
  .meta({
    description: "전체/조건부 알림 브로드캐스트 요청",
    example: {
      title: "새로운 기능이 출시되었습니다!",
      body: "지금 바로 확인해보세요.",
      purpose: "ENGAGEMENT",
      targetFilter: "ALL",
    },
  });

export const targetedNotificationSchema = broadcastNotificationSchema
  .omit({ targetFilter: true })
  .extend({
    userIds: z
      .array(entityIdSchema)
      .min(1, "최소 1명의 사용자를 선택해주세요")
      .max(1000, "최대 1000명까지 선택할 수 있습니다")
      .meta({ description: "알림 대상 사용자 ID 목록" }),
  })
  .meta({
    description: "특정 사용자 대상 알림 요청",
    example: {
      title: "특별 할인 안내",
      body: "프리미엄 구독 50% 할인 중!",
      purpose: "ENGAGEMENT",
      userIds: ["clz7x5p8k0001qz0z8z8z8z8z", "clz7x5p8k0002qz0z8z8z8z8z"],
    },
  });
