import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { InviteCode } from "../../../shared/domain/invite-code.vo.js";
import type { InviteWithInviterReadModel } from "../read-models/inviter-profile.read-model.js";

export abstract class InviteReaderPort {
  // 수락 잠금의 키를 고를 때만 사용한다. 공개 여부와 프로필은 잠금 뒤 다시 확인한다
  abstract findInviterIdByCode(code: InviteCode): Promise<UserId | null>;
  // 코드 UNIQUE 인덱스로 초대를 읽고 초대한 사람 프로필을 붙인다. 탈퇴 대기 중인 사람의 초대는 null이다
  abstract findByCodeWithInviter(code: InviteCode): Promise<InviteWithInviterReadModel | null>;
}
