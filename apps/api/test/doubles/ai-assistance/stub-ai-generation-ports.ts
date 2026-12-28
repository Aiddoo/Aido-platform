import type { PremiumFeature } from "@aido/api/vocabulary";

import type { EntitlementReaderPort } from "#api/modules/access/feature-grants/access-feature-grants.public";
import { AiClientAppVersionReaderPort } from "#api/modules/ai-assistance/ai-generations/application/ports/client-app-version.reader.port";
import { TodoStatsReaderPort } from "#api/modules/ai-assistance/ai-reports/application/ports/todo-stats.reader.port";
import type {
  ActivityPeriod,
  AggregateParams,
  AggregationInputs,
} from "#api/modules/ai-assistance/ai-reports/domain/ai-reports.constants";
import type { UserMutationLockPort } from "#api/modules/identity/users/identity-users.public";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

/** 콜백 조립 Stub. 실제 PostgreSQL rollback/lock 보장은 Integration에서 검증한다. */
export class StubAiGenerationUnitOfWork implements UnitOfWorkPort {
  depth = 0;
  runs = 0;
  async run<T>(work: () => Promise<T>): Promise<T> {
    this.runs += 1;
    this.depth += 1;
    try {
      return await work();
    } finally {
      this.depth -= 1;
    }
  }
}

export class StubAiGenerationAccess
  implements
    Pick<EntitlementReaderPort, "can" | "canInTransaction">,
    Pick<UserMutationLockPort, "lockById">
{
  role = "USER";
  subscriptionStatus = "ACTIVE";
  status = "ACTIVE";
  deletedAt: Date | null = null;
  exists = true;
  readonly reads: Array<{ inUnitOfWork: boolean; eligible: boolean }> = [];
  readonly locks: boolean[] = [];
  readonly unitOfWork: StubAiGenerationUnitOfWork;

  constructor(unitOfWork: StubAiGenerationUnitOfWork) {
    this.unitOfWork = unitOfWork;
  }
  async can(userId: UserId, feature: PremiumFeature): Promise<boolean> {
    return this.canInTransaction(userId, feature);
  }
  async canInTransaction(_userId: UserId, _feature: PremiumFeature): Promise<boolean> {
    const eligible =
      this.exists &&
      this.status === "ACTIVE" &&
      this.deletedAt === null &&
      (this.role === "ADMIN" || this.subscriptionStatus === "ACTIVE");
    this.reads.push({ inUnitOfWork: this.unitOfWork.depth > 0, eligible });
    return eligible;
  }
  async lockById(_userId: UserId): Promise<boolean> {
    this.locks.push(this.unitOfWork.depth > 0);
    return this.exists;
  }
}

export class StubAiTodoStatsReader extends TodoStatsReaderPort {
  readonly calls: AggregateParams[] = [];
  readonly activityChecks: ActivityPeriod[] = [];
  inputs: AggregationInputs = {
    dailyTotalGroups: [],
    dailyCompletedGroups: [],
    prevTotalCount: 0,
    prevCompletedCount: 0,
    catTotalGroups: [],
    catCompletedGroups: [],
    categories: [],
    completedTodos: [],
  };
  async fetchAggregationInputs(params: AggregateParams) {
    this.calls.push(structuredClone(params));
    return structuredClone(this.inputs);
  }

  async hasActivity(period: ActivityPeriod) {
    this.activityChecks.push(structuredClone(period));
    return this.inputs.dailyTotalGroups.length > 0;
  }
}

/** 예약 작업이 읽는 사용자의 앱 버전. 기본은 버전을 알 수 없는 사용자(오래된 앱과 같게 처리)다 */
export class StubAiClientAppVersion extends AiClientAppVersionReaderPort {
  latestAppVersion: string | null = null;

  async findLatestAppVersion(): Promise<string | null> {
    return this.latestAppVersion;
  }
}
