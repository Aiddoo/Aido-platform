import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { AccessState } from "../../../shared/domain/entitlement.domain-service.js";
import type { AccessSnapshotReadModel } from "../read-models/access-snapshot.read-model.js";

/** 권한 판단에 필요한 사용자 상태. 저장된 구독 projection과 스토어 유예로 끝나는 시각을 함께 읽는다. */
export abstract class AccessStateReaderPort {
  /** 활성 사용자만 보는 조회와 계정 전체 조회 모두 구독과 지급 합계를 같은 시점에 읽는다. */
  abstract readSnapshot(
    userId: UserId,
    filter: { readonly activeOnly: boolean },
  ): Promise<AccessSnapshotReadModel>;
  /** 반복 규칙을 멈추지 않을 활성 사용자만 한 번에 확인한다. */
  abstract listDormancyExemptUserIds(
    userIds: readonly UserId[],
    at: Temporal.Instant,
  ): Promise<ReadonlySet<string>>;
  /** 계정 상태와 무관하게 사용자가 있으면 돌려준다. 원장이 사용자 잠금 안에서 쓴다. */
  abstract findAccessState(userId: UserId): Promise<AccessState | null>;
}
