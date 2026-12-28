import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, inArray, isNotNull, isNull, type SQL } from "drizzle-orm";
import { match } from "ts-pattern";
import { z } from "zod";

import { userDeliveryPreference } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import { requireRecord } from "#api/platform/database/database-error.util";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import {
  retentionExperimentAssignment,
  retentionExperimentResult,
  retentionExperimentStage,
} from "#api/platform/database/schema/index";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { parseTimezoneName } from "#api/shared/domain/time/timezone-name";

import { resolveRecipientLocale } from "../../../shared/domain/recipient-locale.domain-service.js";
import type { RetentionAssignmentRepositoryPort } from "../../application/ports/retention-assignment.repository.port.js";
import { RetentionTimezoneReaderPort } from "../../application/ports/retention-timezone.reader.port.js";
import type {
  RetentionStageCandidateReadModel,
  RetentionStageCursorReadModel,
} from "../../application/read-models/retention-stage-candidate.read-model.js";
import type { RetentionAssignmentId } from "../../domain/retention-assignment-id.vo.js";
import type { RetentionAssignment } from "../../domain/retention-assignment.aggregate.js";
import { RETENTION_EXPERIMENT_KEY } from "../../domain/retention-assignments.constants.js";
import type { RetentionD7Result } from "../../domain/retention-d7-result.vo.js";
import type {
  RetentionStage,
  RetentionStagePrimitives,
} from "../../domain/retention-stage.entity.js";
import { toRetentionAssignments } from "./retention-assignment-row.mapper.js";
import {
  dueRetentionStageCandidates,
  retentionStageCandidateRowSchema,
} from "./retention-due-stage.query-fragment.js";

@Injectable()
export class DrizzleRetentionAssignmentRepository implements RetentionAssignmentRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;
  readonly #timezones: RetentionTimezoneReaderPort;

  constructor(
    transactionHost: TransactionHost<DrizzleTransactionalAdapter>,
    timezones: RetentionTimezoneReaderPort,
  ) {
    this.#transactionHost = transactionHost;
    this.#timezones = timezones;
  }

  async findByUserId(userId: UserId): Promise<RetentionAssignment | null> {
    const [assignment] = toRetentionAssignments(
      await this.#assignmentRows(
        and(
          eq(retentionExperimentAssignment.userId, userId.value),
          eq(retentionExperimentAssignment.experimentKey, RETENTION_EXPERIMENT_KEY),
        ),
      ),
    );
    return assignment ?? null;
  }

  async listByIds(
    ids: readonly RetentionAssignmentId[],
  ): Promise<ReadonlyMap<string, RetentionAssignment>> {
    if (ids.length === 0) {
      return new Map();
    }
    const assignments = toRetentionAssignments(
      await this.#assignmentRows(
        inArray(
          retentionExperimentAssignment.id,
          ids.map((id) => id.value),
        ),
      ),
    );
    return new Map(assignments.map((assignment) => [assignment.id.value, assignment]));
  }

  async save(assignment: RetentionAssignment): Promise<boolean> {
    const changes = assignment.pullChanges();
    if (changes.length === 0) {
      return false;
    }
    for (const change of changes) {
      const applied = await match(change)
        .with({ kind: "ENROLLED" }, () => this.#insertAssignment(assignment))
        .with({ kind: "ACTIVATED" }, () => this.#startAssignment(assignment))
        .with({ kind: "STAGE_CLOSED" }, ({ stage }) => this.#closeStage(stage))
        .with({ kind: "STAGE_LINKED" }, ({ stage }) => this.#linkStage(stage))
        .with({ kind: "D7_MEASURED" }, ({ result }) => this.#recordD7Result(assignment, result))
        .exhaustive();
      if (!applied) {
        return false;
      }
    }
    return true;
  }

  async listDueStages(params: {
    readonly dueAt: Temporal.Instant;
    readonly after?: RetentionStageCursorReadModel;
    readonly limit: number;
  }): Promise<RetentionStageCandidateReadModel[]> {
    const validTimezones = await this.#scheduledStageTimezones();
    const result = await this.#db.execute<Record<string, unknown>>(
      dueRetentionStageCandidates({ ...params, validTimezones }),
    );
    return z
      .array(retentionStageCandidateRowSchema)
      .parse(result.rows)
      .map((row) => ({
        ...row,
        locale: resolveRecipientLocale({ storedLocale: row.locale, lastRequestLocale: null }),
        incompleteCount: row.todoCount - row.completedCount,
      }));
  }

  get #db() {
    return this.#transactionHost.tx;
  }

  #assignmentRows(condition: SQL | undefined) {
    return this.#db
      .select({ assignment: retentionExperimentAssignment, stage: retentionExperimentStage })
      .from(retentionExperimentAssignment)
      .leftJoin(
        retentionExperimentStage,
        eq(retentionExperimentStage.assignmentId, retentionExperimentAssignment.id),
      )
      .where(condition);
  }

  // 같은 사용자의 배정이 이미 있으면 아무것도 바꾸지 않는다
  async #insertAssignment(assignment: RetentionAssignment): Promise<boolean> {
    const { id, userId, variant, startedAt, stages } = assignment.toPrimitives();
    const inserted = await this.#db
      .insert(retentionExperimentAssignment)
      .values({ id, userId, experimentKey: RETENTION_EXPERIMENT_KEY, variant, startedAt })
      .onConflictDoNothing({
        target: [retentionExperimentAssignment.userId, retentionExperimentAssignment.experimentKey],
      })
      .returning({ id: retentionExperimentAssignment.id });
    if (inserted.length === 0) {
      return false;
    }
    if (stages.length > 0) {
      await this.#db.insert(retentionExperimentStage).values(stages.map(toStageInsert(id)));
    }
    return true;
  }

  async #startAssignment(assignment: RetentionAssignment): Promise<boolean> {
    const { id, startedAt, stages } = assignment.toPrimitives();
    const started = await this.#db
      .update(retentionExperimentAssignment)
      .set({ startedAt })
      .where(
        and(
          eq(retentionExperimentAssignment.id, id),
          isNull(retentionExperimentAssignment.startedAt),
        ),
      )
      .returning({ id: retentionExperimentAssignment.id });
    if (started.length !== 1) {
      return false;
    }
    await this.#db
      .insert(retentionExperimentStage)
      .values(stages.map(toStageInsert(id)))
      .onConflictDoNothing();
    return true;
  }

  async #closeStage(stage: RetentionStage): Promise<boolean> {
    const { id, status, skipReason, processedAt, updatedAt } = stage.toPrimitives();
    const closed = await this.#db
      .update(retentionExperimentStage)
      .set(
        status === "SKIPPED"
          ? { status, skipReason, processedAt, updatedAt }
          : { status, processedAt, updatedAt },
      )
      .where(
        and(eq(retentionExperimentStage.id, id), eq(retentionExperimentStage.status, "SCHEDULED")),
      )
      .returning({ id: retentionExperimentStage.id });
    return closed.length === 1;
  }

  async #linkStage(stage: RetentionStage): Promise<boolean> {
    const { id, notificationId, updatedAt } = stage.toPrimitives();
    const [linked] = await this.#db
      .update(retentionExperimentStage)
      .set({ notificationId, updatedAt })
      .where(eq(retentionExperimentStage.id, id))
      .returning({ id: retentionExperimentStage.id });
    requireRecord(linked);
    return true;
  }

  async #recordD7Result(
    assignment: RetentionAssignment,
    result: RetentionD7Result,
  ): Promise<boolean> {
    const { returnedWithinD7, todoActionWithinD7, measuredAt } = result.value;
    await this.#db
      .insert(retentionExperimentResult)
      .values({
        assignmentId: assignment.id.value,
        returnedWithinD7,
        todoActionWithinD7,
        measuredAt,
      })
      .onConflictDoUpdate({
        target: retentionExperimentResult.assignmentId,
        set: { returnedWithinD7, todoActionWithinD7, measuredAt },
      });
    return true;
  }

  // DB와 앱의 tzdata 버전이 다를 수 있어 양쪽에 있는 이름만 AT TIME ZONE에 넘긴다.
  async #scheduledStageTimezones(): Promise<string[]> {
    const postgresNames = new Set(await this.#timezones.listAvailableTimezones());
    const preference = userDeliveryPreference();
    const rows = await this.#db
      .selectDistinct({ timezone: preference.timezone })
      .from(retentionExperimentStage)
      .innerJoin(
        retentionExperimentAssignment,
        eq(retentionExperimentAssignment.id, retentionExperimentStage.assignmentId),
      )
      .innerJoin(preference, eq(preference.userId, retentionExperimentAssignment.userId))
      .where(
        and(
          eq(retentionExperimentStage.status, "SCHEDULED"),
          eq(retentionExperimentAssignment.experimentKey, RETENTION_EXPERIMENT_KEY),
          isNotNull(retentionExperimentAssignment.startedAt),
        ),
      );
    return rows.flatMap(({ timezone }) =>
      postgresNames.has(timezone) && parseTimezoneName(timezone) != null ? [timezone] : [],
    );
  }
}

// 단계 행의 생성 시각은 DB 기본값이다. 처음 쓴 시각은 시작 시각이다
function toStageInsert(assignmentId: string) {
  return (stage: RetentionStagePrimitives): typeof retentionExperimentStage.$inferInsert => ({
    id: stage.id,
    assignmentId,
    stage: stage.stage,
    updatedAt: stage.updatedAt,
  });
}
