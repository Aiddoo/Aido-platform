import { inviteCodeSchema as inviteCodeContractSchema } from '@aido/api/contracts/invite/v1';

import { parseInviteCode } from '../domains/invite-code.model';

describe('parseInviteCode', () => {
  it.each(['k7m2-qx', ' K7M2QX ', 'K7M2Q0', 'K7M2QXZ', 'K7M2Q'])(
    '%p를 서버 초대 코드 검증과 같게 판단한다',
    (raw) => {
      // Given
      const contract = inviteCodeContractSchema.safeParse(raw);

      // When
      const result = parseInviteCode(raw);

      // Then
      expect(result).toBe(contract.success ? contract.data : null);
    },
  );
});
