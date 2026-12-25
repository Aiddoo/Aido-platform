import { NUDGE_AVAILABILITY_STATES } from '@aido/api/vocabulary';
import { hasInstantPassed, type Instant, instantSchema } from '@src/shared/date/instant';
import { z } from 'zod';

/** 할 일, 친구, 초대한 친구가 함께 싣는 콕 상태. 다시 보낼 수 있는 시각은 SENT에만 있고 서버만 정한다 */
export const nudgeAvailabilitySchema = z.object({
  state: z.enum(NUDGE_AVAILABILITY_STATES),
  availableAt: instantSchema.nullable(),
});
export type NudgeAvailability = z.infer<typeof nudgeAvailabilitySchema>;
export type NudgeAvailabilityState = NudgeAvailability['state'];

/** 방금 보낸 콕. 다시 보낼 시각은 서버만 알아 다시 받을 때까지 비워 둔다 */
export function createSentNudgeAvailability(): NudgeAvailability {
  return { state: 'SENT', availableAt: null };
}

export const NudgeAvailabilityPolicy = {
  // 받은 시각이 지나면 다시 묻지 않아도 보낼 수 있다. 보낼 대상이 아니면 시각과 상관없이 아니다
  getState(availability: NudgeAvailability, now: Instant): NudgeAvailabilityState {
    return availability.state === 'SENT' &&
      availability.availableAt != null &&
      hasInstantPassed(availability.availableAt, now)
      ? 'AVAILABLE'
      : availability.state;
  },

  canNudge(availability: NudgeAvailability, now: Instant): boolean {
    return this.getState(availability, now) === 'AVAILABLE';
  },
};
