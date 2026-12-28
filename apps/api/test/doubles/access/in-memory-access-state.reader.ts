import type { SubscriptionStatus, UserRole } from "@aido/api/vocabulary";

import { AccessStateReaderPort } from "#api/modules/access/feature-grants/application/ports/access-state.reader.port";
import type { AccessSnapshotReadModel } from "#api/modules/access/feature-grants/application/read-models/access-snapshot.read-model";
import {
  type AccessState,
  resolveAccessSubject,
  isExemptFromDormancy,
} from "#api/modules/access/shared/domain/entitlement.domain-service";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { InMemoryFeatureGrantRepository } from "./in-memory-feature-grant.repository.js";

/** 권한 판단과 AI_PLAN 카운터가 읽는 사용자 행(User). 원장·잠금 대역이 같은 Map을 함께 본다. */
export interface InMemoryAccessUser {
  role: UserRole;
  subscriptionStatus: SubscriptionStatus;
  /** 스토어 유예까지 반영한 프리미엄이 끝나는 시각. null이면 웹훅이 바꿀 때까지 유지한다 */
  accessDeadline: Temporal.Instant | null;
  /** 활성이고 지우지 않은 계정인지. 아니면 읽기 권한 판단은 무료로 본다 */
  isActive: boolean;
  aiUsageCount: number;
  aiUsageResetAt: Temporal.Instant;
}

export class InMemoryAccessStateReader extends AccessStateReaderPort {
  readonly users: Map<string, InMemoryAccessUser>;
  /** 자리 저장소 대역과 같은 행을 읽어 지급한 자리가 바로 보인다 */
  readonly featureGrants: InMemoryFeatureGrantRepository;

  constructor(
    users: Map<string, InMemoryAccessUser> = new Map(),
    featureGrants: InMemoryFeatureGrantRepository = new InMemoryFeatureGrantRepository(),
  ) {
    super();
    this.users = users;
    this.featureGrants = featureGrants;
  }

  async readSnapshot(
    userId: UserId,
    { activeOnly }: { readonly activeOnly: boolean },
  ): Promise<AccessSnapshotReadModel> {
    const user = this.users.get(userId.value);
    if (user == null || (activeOnly && !user.isActive)) {
      return { state: null, grants: {} };
    }
    return { state: toAccessState(user), grants: this.featureGrants.totalFor(userId.value) };
  }

  async listDormancyExemptUserIds(
    userIds: readonly UserId[],
    at: Temporal.Instant,
  ): Promise<ReadonlySet<string>> {
    const exempt = new Set<string>();
    for (const { value } of userIds) {
      const user = this.users.get(value);
      if (
        user?.isActive &&
        isExemptFromDormancy(resolveAccessSubject({ state: toAccessState(user), now: at }).plan)
      ) {
        exempt.add(value);
      }
    }
    return exempt;
  }

  async findAccessState(userId: UserId): Promise<AccessState | null> {
    const user = this.users.get(userId.value);
    return user == null ? null : toAccessState(user);
  }
}

function toAccessState(user: InMemoryAccessUser): AccessState {
  return {
    role: user.role,
    subscriptionStatus: user.subscriptionStatus,
    accessDeadline: user.accessDeadline,
  };
}
