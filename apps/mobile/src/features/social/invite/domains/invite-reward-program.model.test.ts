import { createInviteRewardProgram } from '../__tests__/invite.fixtures';
import { InviteRewardProgramPolicy } from './invite-reward-program.model';

describe('InviteRewardProgramPolicy', () => {
  it('가입한 친구가 받는 프리미엄 일수를 서버가 준 보상에서 읽는다', () => {
    // Given
    const program = createInviteRewardProgram({
      inviteeRewards: [
        { rewardType: 'PREMIUM_DAYS', quantity: 14 },
        { rewardType: 'UNKNOWN', quantity: 0 },
      ],
    });

    // When
    const days = InviteRewardProgramPolicy.getInviteePremiumDays(program);

    // Then
    expect(days).toBe(14);
  });

  it.each([
    {
      name: '첫 단계의 일수를 반환한다',
      milestones: [
        {
          qualifiedCount: 1,
          repeatEvery: 1,
          rewards: [{ rewardType: 'PREMIUM_DAYS' as const, quantity: 3 }],
        },
        {
          qualifiedCount: 5,
          repeatEvery: null,
          rewards: [{ rewardType: 'PREMIUM_DAYS' as const, quantity: 30 }],
        },
      ],
      expected: 3,
    },
    { name: '단계가 없으면 0을 반환한다', milestones: [], expected: 0 },
  ])('초대한 사람이 받는 일수는 $name', ({ milestones, expected }) => {
    // Given
    const program = createInviteRewardProgram({ inviterRewardMilestones: milestones });

    // When
    const days = InviteRewardProgramPolicy.getInviterPremiumDays(program);

    // Then
    expect(days).toBe(expected);
  });
});
