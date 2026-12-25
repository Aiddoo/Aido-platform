import { z } from "zod";

import { nullableDatetimeSchema } from "../../../common/datetime.js";
import { PROFILE_ICON_KEYS } from "../../../vocabulary/auth.constants.js";
import {
  CAT_BADGE_GOAL_TYPES,
  CAT_BADGE_UNKNOWN,
} from "../../../vocabulary/cat-badge.constants.js";

export const catBadgeSchema = z
  .object({
    id: z
      .enum([...PROFILE_ICON_KEYS, CAT_BADGE_UNKNOWN])
      .catch(CAT_BADGE_UNKNOWN)
      .meta({
        description:
          "고양이. 프로필 아이콘과 같은 이름이고, 앱이 모르는 새 고양이는 UNKNOWN으로 읽는다",
      }),
    goalType: z
      .enum([...CAT_BADGE_GOAL_TYPES, CAT_BADGE_UNKNOWN])
      .catch(CAT_BADGE_UNKNOWN)
      .meta({
        description:
          "만나는 기준 (RECORDED_WEEKS: 기록이 있는 주, PERFECT_WEEKS: 할 일을 모두 끝낸 주, STREAK_WEEKS: 기록이 이어진 주, COMPLETED_TODOS: 끝낸 할 일. 앱이 모르는 새 기준은 UNKNOWN으로 읽는다)",
      }),
    targetCount: z.int().positive().meta({ description: "만나는 데 필요한 수" }),
    currentCount: z.int().nonnegative().meta({
      description:
        "끝난 주까지 센 수. 이번 주는 들어 있지 않고 목표를 넘어도 그대로 센다. STREAK_WEEKS는 가장 최근 기록에서 끝나는 연속이라 끊기면 줄어든다. COMPLETED_TODOS는 주간 기록의 합이라 여러 날에 걸친 할 일은 날마다 센다",
    }),
    achievedAt: nullableDatetimeSchema.meta({
      description:
        "목표를 처음 채운 주가 사용자 시간대에서 끝난 순간 (ISO 8601 UTC). 아직이면 null이고, 한 번 채우면 연속이 끊겨도 남는다",
    }),
  })
  .meta({
    example: {
      id: "black_cat",
      goalType: "STREAK_WEEKS",
      targetCount: 4,
      currentCount: 2,
      achievedAt: "2026-10-25T15:00:00.000Z",
    },
  });

export const catBadgeListResponseSchema = z
  .object({
    items: z.array(catBadgeSchema).meta({
      description:
        "고양이 배지 전부. 고양이마다 하나이고(지금 9마리) 아직 만나지 못한 것도 들어 있다. 차례는 서버가 정한다",
    }),
  })
  .meta({
    example: {
      items: [
        {
          id: "default",
          goalType: "RECORDED_WEEKS",
          targetCount: 1,
          currentCount: 12,
          achievedAt: "2026-10-04T15:00:00.000Z",
        },
        {
          id: "white_cat",
          goalType: "COMPLETED_TODOS",
          targetCount: 100,
          currentCount: 87,
          achievedAt: null,
        },
      ],
    },
  });

export type CatBadgeListResponse = z.infer<typeof catBadgeListResponseSchema>;
