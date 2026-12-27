import { CAT_BADGE_GOAL_TYPES, PROFILE_ICON_KEYS } from '@aido/api/vocabulary';
import { type Instant, instantSchema, toEpochMs } from '@src/shared/date/instant';
import { maxBy, orderBy } from 'es-toolkit';
import { z } from 'zod';

export const catBadgeSchema = z.object({
  id: z.enum(PROFILE_ICON_KEYS),
  goalType: z.enum(CAT_BADGE_GOAL_TYPES),
  targetCount: z.int().positive(),
  currentCount: z.int().nonnegative(),
  /** 만난 순간. 아직 만나지 못했으면 null이다 */
  achievedAt: instantSchema.nullable(),
});
export type CatBadge = z.infer<typeof catBadgeSchema>;

/** 화면을 열 때 알릴 만남. `catchUp`은 이 기기에서 처음 여는데 이미 여럿을 만난 사람이라 축하하지 않고 알리기만 한다 */
type CatBadgeCelebration =
  | { type: 'none' }
  | { type: 'catchUp'; badges: CatBadge[] }
  | { type: 'celebrate'; badges: CatBadge[] };

interface GoalCounts {
  targetCount: number;
  currentCount: number;
}

export function calculateRemainingCount({ targetCount, currentCount }: GoalCounts): number {
  return Math.max(0, targetCount - currentCount);
}

/** 0부터 1까지. 목표를 넘겨 세어도 1이다 */
export function calculateProgressRatio({ targetCount, currentCount }: GoalCounts): number {
  return Math.min(1, currentCount / targetCount);
}

export const CatBadgePolicy = {
  /** 센 수가 아니라 만난 순간으로 정한다. 연속이 끊겨 센 수가 줄어도 만난 고양이는 남는다 */
  isAchieved(badge: CatBadge): badge is CatBadge & { achievedAt: Instant } {
    return badge.achievedAt != null;
  },

  getAchievedIds(badges: readonly CatBadge[]): CatBadge['id'][] {
    return badges.filter((badge) => this.isAchieved(badge)).map((badge) => badge.id);
  },

  getRemainingCount(badge: CatBadge): number {
    return this.isAchieved(badge) ? 0 : calculateRemainingCount(badge);
  },

  getProgressRatio(badge: CatBadge): number {
    return calculateProgressRatio(badge);
  },

  /** 다음에 만날 고양이. 목표를 가장 많이 채운 것이고 같으면 앞의 것이다. 모두 만났으면 null이다 */
  findNearest(badges: readonly CatBadge[]): CatBadge | null {
    return (
      maxBy(
        badges.filter((badge) => !this.isAchieved(badge)),
        (badge) => this.getProgressRatio(badge),
      ) ?? null
    );
  },

  /** 만났지만 아직 축하하지 않은 고양이. 최근에 만난 것이 먼저이고 같은 순간이면 받은 차례다 */
  getNewlyAchieved(
    badges: readonly CatBadge[],
    celebratedIds: readonly CatBadge['id'][],
  ): CatBadge[] {
    return orderBy(
      badges
        .filter((badge) => this.isAchieved(badge))
        .filter((badge) => !celebratedIds.includes(badge.id)),
      [(badge) => toEpochMs(badge.achievedAt)],
      ['desc'],
    );
  },

  /** celebratedIds가 null이면 이 기기에서 처음 여는 것이고, 빈 목록이면 한 마리도 만나기 전에 열어 본 것이다 */
  getCelebration(
    badges: readonly CatBadge[],
    celebratedIds: readonly CatBadge['id'][] | null,
  ): CatBadgeCelebration {
    const newlyAchieved = this.getNewlyAchieved(badges, celebratedIds ?? []);
    if (newlyAchieved.length === 0) {
      return { type: 'none' };
    }
    const isCatchingUp = celebratedIds == null && 1 < newlyAchieved.length;
    return { type: isCatchingUp ? 'catchUp' : 'celebrate', badges: newlyAchieved };
  },
};
