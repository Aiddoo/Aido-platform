import { toInstant } from '@src/shared/date/instant';

import inviteWindowCases from '../../../../../packages/api/test/fixtures/invite-redeem-window-cases.json';
import { isWithinInviteRedeemWindow } from './invite-redeem-window.model';

describe('isWithinInviteRedeemWindow', () => {
  it.each(inviteWindowCases)('서버와 같은 기간 표: $name', ({ joinedAt, now, expected }) => {
    // When
    const result = isWithinInviteRedeemWindow({
      startedAt: toInstant(joinedAt),
      now: toInstant(now),
    });

    // Then
    expect(result).toBe(expected);
  });
});
