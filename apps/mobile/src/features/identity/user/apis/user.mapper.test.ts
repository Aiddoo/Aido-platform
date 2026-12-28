import { mapValues } from 'es-toolkit';

import { PREMIUM_ACCESS_EXAMPLES } from '../__tests__/premium-access.fixtures';
import { PREMIUM_ME_EXAMPLES } from '../__tests__/premium-me.fixtures';
import { createCurrentUserDto } from '../__tests__/user.fixtures';
import { currentUserResponseSchema } from '../schemas/user-response.schema';
import { toUser } from './user.mapper';

describe('toUser', () => {
  const examples = mapValues(PREMIUM_ME_EXAMPLES, (dto, scenario) => ({ scenario, dto }));
  it.each(Object.values(examples))(
    '내 정보 응답의 이용권을 앱 모델로 옮긴다 ($scenario)',
    ({ scenario, dto }) => {
      // Given
      const expected = PREMIUM_ACCESS_EXAMPLES[scenario];

      // When
      const result = toUser(dto);

      // Then
      expect(result.premiumAccess).toEqual(expected);
    },
  );

  it.each([
    ['서버가 체험이라고 보내면 체험으로 옮긴다', true, true],
    ['서버가 체험이 아니라고 보내면 체험이 아닌 것으로 옮긴다', false, false],
  ] as const)('%s', (_case, premiumIsTrial, expected) => {
    // Given
    const dto = { ...PREMIUM_ME_EXAMPLES.trialDuringReward, premiumIsTrial };

    // When
    const result = toUser(dto);

    // Then
    expect(result.premiumAccess.isTrial).toBe(expected);
  });
});

describe('currentUserResponseSchema', () => {
  it('프리미엄 효력·권한이 빠진 응답은 받아들이지 않는다', () => {
    // Given
    const { isPremium: _isPremium, entitlements: _entitlements, ...dto } = createCurrentUserDto();

    // When
    const result = currentUserResponseSchema.safeParse(dto);

    // Then
    expect(result.success).toBe(false);
  });
});
