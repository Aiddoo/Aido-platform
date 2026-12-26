import { z } from "zod";

import { datetimeSchema, nullableDatetimeSchema } from "../../../common/datetime.js";
import { entityIdSchema } from "../../../common/entity-id.js";
import { USER_TAG_LENGTH } from "../../../vocabulary/follow.constants.js";
import { REDEEM_OUTCOME } from "../../../vocabulary/invite.constants.js";
import { nudgeAvailabilitySchema } from "../../nudge/v1/nudge.common.js";
import {
  inviteCodeFormatSchema,
  inviteFriendshipSchema,
  invitedFriendRejectionReasonSchema,
  invitedFriendStatusSchema,
  inviteRewardSchema,
  inviterRewardMilestoneSchema,
  premiumCapStateSchema,
} from "./invite.common.js";

const userTagSchema = z
  .string()
  .length(USER_TAG_LENGTH)
  .meta({ description: "사용자 태그 (8자 영숫자 대문자, 예: JOHN2026)" });
const userNameSchema = z.string().nullable().meta({ description: "사용자 이름 (미설정 시 null)" });
const profileImageSchema = z
  .string()
  .nullable()
  .meta({ description: "프로필 이미지 (고양이 아이콘 키 또는 URL, 미설정 시 null)" });

const rewardProgramExample = {
  inviteeRewards: [{ rewardType: "PREMIUM_DAYS", quantity: 7 }],
  inviterRewardMilestones: [
    {
      qualifiedCount: 1,
      repeatEvery: 1,
      rewards: [
        { rewardType: "PREMIUM_DAYS", quantity: 7 },
        { rewardType: "FRIEND_SLOT", quantity: 1 },
      ],
    },
  ],
  minActiveDays: 2,
  rewardCaps: { premiumDaysPer30Days: 30, premiumDaysTotal: 90 },
};

export const inviteRewardProgramSchema = z
  .object({
    inviteeRewards: z
      .array(inviteRewardSchema)
      .meta({ description: "초대받은 사람이 가입하고 받는 보상" }),
    inviterRewardMilestones: z
      .array(inviterRewardMilestoneSchema)
      .meta({ description: "초대한 사람이 사용 시작 인원마다 받는 보상 단계" }),
    minActiveDays: z.int().positive().meta({
      description: "사용 시작으로 세는, 할 일을 끝낸 서로 다른 날짜 수 (양의 정수)",
    }),
    rewardCaps: z
      .object({
        premiumDaysPer30Days: z
          .int()
          .positive()
          .meta({ description: "최근 30일 동안 받을 수 있는 프리미엄 일수" }),
        premiumDaysTotal: z
          .int()
          .positive()
          .meta({ description: "누적으로 받을 수 있는 프리미엄 일수" }),
      })
      .meta({ description: "초대한 사람 보상 상한" }),
  })
  .meta({
    description: "모두에게 같은 초대 보상 규칙 (사람마다 다른 진행은 담지 않는다)",
    example: rewardProgramExample,
  });

export type InviteRewardProgram = z.infer<typeof inviteRewardProgramSchema>;

// 로그인 전 미리보기는 코드만으로 열리므로 친구 요청에 쓰는 userTag는 싣지 않는다
export const invitePreviewInviterSchema = z
  .object({
    name: userNameSchema,
    profileImage: profileImageSchema,
  })
  .meta({
    description: "초대한 사람 공개 프로필 (로그인 전에도 보이므로 이름과 프로필 이미지만 담는다)",
  });

export const invitePreviewResponseSchema = z
  .object({
    inviter: invitePreviewInviterSchema,
    rewardProgram: inviteRewardProgramSchema,
  })
  .meta({
    example: {
      inviter: { name: "매튜", profileImage: "orange_tabby" },
      rewardProgram: rewardProgramExample,
    },
  });

export type InvitePreviewResponse = z.infer<typeof invitePreviewResponseSchema>;

export const inviterSummarySchema = invitePreviewInviterSchema
  .extend({
    userId: entityIdSchema.meta({ description: "초대한 사람 사용자 ID" }),
    userTag: userTagSchema,
  })
  .meta({ description: "초대한 사람 요약 (환영 화면과 친구 화면 이동용)" });

export const inviteMilestoneSchema = z
  .object({
    qualifiedCount: z
      .int()
      .positive()
      .meta({ description: "이 단계에 도달하는 누적 사용 시작 친구 수 (양의 정수)" }),
    rewards: z.array(inviteRewardSchema).meta({ description: "이 단계에서 받는 보상 목록" }),
  })
  .meta({ description: "초대한 사람 보상 단계" });

export const myInviteResponseSchema = z
  .object({
    code: inviteCodeFormatSchema,
    link: z.url().meta({ description: "초대 링크 (예: https://aido.kr/i/K7M2QX)" }),
    waitingCount: z
      .int()
      .nonnegative()
      .meta({ description: "가입했지만 아직 사용 시작 전인 친구 수 (음이 아닌 정수)" }),
    qualifiedCount: z
      .int()
      .nonnegative()
      .meta({ description: "사용 시작까지 마친 친구 수 (음이 아닌 정수)" }),
    premiumDaysInWindow: z.int().nonnegative().meta({
      description: "최근 30일 동안 초대로 받은 프리미엄 일수 (월 상한 판단용, 음이 아닌 정수)",
    }),
    totalPremiumDays: z.int().nonnegative().meta({
      description: "지금까지 초대로 받은 프리미엄 일수 (누적 상한 판단용, 음이 아닌 정수)",
    }),
    premiumCapState: premiumCapStateSchema,
    nextMilestone: inviteMilestoneSchema
      .nullable()
      .meta({ description: "다음 보상 단계 (더 받을 단계가 없으면 null)" }),
    rewardsEarned: z
      .array(inviteRewardSchema)
      .meta({ description: "지금까지 받은 보상의 종류별 합계 (받은 적 없는 종류는 빠진다)" }),
    createdAt: datetimeSchema.meta({ description: "현재 초대 코드 발급 시각 (ISO 8601 UTC)" }),
    rewardProgram: inviteRewardProgramSchema,
  })
  .meta({
    example: {
      code: "K7M2QX",
      link: "https://aido.kr/i/K7M2QX",
      waitingCount: 1,
      qualifiedCount: 2,
      premiumDaysInWindow: 14,
      totalPremiumDays: 14,
      premiumCapState: "AVAILABLE",
      nextMilestone: {
        qualifiedCount: 3,
        rewards: [
          { rewardType: "PREMIUM_DAYS", quantity: 7 },
          { rewardType: "FRIEND_SLOT", quantity: 1 },
        ],
      },
      rewardsEarned: [
        { rewardType: "PREMIUM_DAYS", quantity: 14 },
        { rewardType: "FRIEND_SLOT", quantity: 2 },
      ],
      createdAt: "2026-11-01T09:00:00.000Z",
      rewardProgram: rewardProgramExample,
    },
  });

export const invitedFriendResponseSchema = z
  .object({
    userId: entityIdSchema.meta({
      description: "초대받은 사람 사용자 ID (다음 페이지 cursor로 쓴다)",
    }),
    name: userNameSchema,
    userTag: userTagSchema,
    profileImage: profileImageSchema,
    status: invitedFriendStatusSchema,
    activeDayCount: z.int().nonnegative().meta({
      description: "할 일을 완료한 서로 다른 날짜 수 (초대받은 사람 시간대 기준, 음이 아닌 정수)",
    }),
    joinedAt: datetimeSchema.meta({ description: "초대 수락 시각 (ISO 8601 UTC)" }),
    qualifiedAt: nullableDatetimeSchema.meta({
      description: "사용 시작 시각 (ISO 8601 UTC, 아직이면 null)",
    }),
    rejectionReason: invitedFriendRejectionReasonSchema.optional().meta({
      description: "REJECTED일 때만 보상 제외 사유, 그 밖의 상태는 null (구버전 서버는 생략)",
    }),
    expiresAt: nullableDatetimeSchema.meta({
      description:
        "사용 시작을 기다리는 마감 (ISO 8601 UTC, JOINED일 때만 값이 있고 나머지는 null)",
    }),
    remindNudgeAvailability: nudgeAvailabilitySchema.meta({
      description:
        "이 사람에게 리마인드 콕을 보낼 수 있는지. 친구가 아니거나 X-Timezone의 오늘 할 일이 있으면 UNAVAILABLE이다",
    }),
  })
  .meta({
    example: {
      userId: "clz7x5p8k0005qz0z8z8z8z8z",
      name: "존",
      userTag: "JOHN2026",
      profileImage: "russian_blue",
      status: "JOINED",
      activeDayCount: 1,
      joinedAt: "2026-11-02T10:30:00.000Z",
      qualifiedAt: null,
      expiresAt: "2026-11-16T10:30:00.000Z",
      remindNudgeAvailability: { state: "AVAILABLE", availableAt: null },
    },
  });

export const invitedFriendsListResponseSchema = z
  .object({
    items: z
      .array(invitedFriendResponseSchema)
      .meta({ description: "초대한 친구 목록 (joinedAt 내림차순, 같으면 수락 기록 순서의 역순)" }),
    totalCount: z.int().nonnegative().meta({ description: "전체 초대한 친구 수 (음이 아닌 정수)" }),
    hasMore: z.boolean().meta({ description: "다음 페이지 존재 여부" }),
  })
  .meta({
    example: {
      items: [
        {
          userId: "clz7x5p8k0005qz0z8z8z8z8z",
          name: "존",
          userTag: "JOHN2026",
          profileImage: "russian_blue",
          status: "QUALIFIED",
          activeDayCount: 2,
          joinedAt: "2026-11-02T10:30:00.000Z",
          qualifiedAt: "2026-11-03T12:00:00.000Z",
          expiresAt: null,
          remindNudgeAvailability: { state: "UNAVAILABLE", availableAt: null },
        },
      ],
      totalCount: 3,
      hasMore: false,
    },
  });

export const redeemInviteResponseSchema = z
  .discriminatedUnion("outcome", [
    z
      .object({
        outcome: z.literal(REDEEM_OUTCOME.REDEEMED),
        inviter: inviterSummarySchema,
        friendship: inviteFriendshipSchema,
        rewards: z.array(inviteRewardSchema).meta({
          description: "초대받은 사람이 받은 보상 (같은 기기·같은 신원으로 이미 받았으면 빈 배열)",
        }),
        isReplay: z.boolean().optional().meta({
          description:
            "이미 수락한 같은 초대를 다시 수락해 처음 결과를 돌려줬으면 true. 보상은 처음 받은 것이고 새로 주지 않습니다",
        }),
      })
      .meta({ description: "신규 사용자가 초대를 수락함" }),
    z
      .object({
        outcome: z.literal(REDEEM_OUTCOME.CONNECTED),
        inviter: inviterSummarySchema,
        friendship: inviteFriendshipSchema,
      })
      .meta({ description: "기존 사용자가 보상 없이 친구를 맺음" }),
    z
      .object({
        outcome: z.literal(REDEEM_OUTCOME.ALREADY_FRIENDS),
        inviter: inviterSummarySchema,
      })
      .meta({ description: "이미 친구라서 바뀐 것이 없음" }),
  ])
  .meta({
    description: "초대 수락 결과 (outcome 판별 유니온)",
    example: {
      outcome: "REDEEMED",
      inviter: {
        userId: "clz7x5p8k0001qz0z8z8z8z8z",
        name: "매튜",
        userTag: "MATT2025",
        profileImage: "orange_tabby",
      },
      friendship: "FRIENDS",
      rewards: [{ rewardType: "PREMIUM_DAYS", quantity: 7 }],
    },
  });

export const inviteAvailabilityResponseSchema = z
  .object({
    enabled: z.boolean().meta({ description: "친구 초대 기능 사용 가능 여부" }),
  })
  .meta({ example: { enabled: true } });
