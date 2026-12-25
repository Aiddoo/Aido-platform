import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, desc, eq } from "drizzle-orm";

import { isUniqueConstraintViolation } from "#api/platform/database/database-error.util";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { tupleLessThan } from "#api/platform/database/keyset";
import { aiReport } from "#api/platform/database/schema/ai-assistance.schema";
import { nextSequenceValue } from "#api/platform/database/sequence";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { duplicateAiReport } from "../../application/ai-reports.errors.js";
import { AiReportRepositoryPort } from "../../application/ports/ai-report.repository.port.js";
import { AiReportId } from "../../domain/ai-report-id.vo.js";
import type { AiReport } from "../../domain/ai-report.aggregate.js";
import type { ReportType } from "../../domain/ai-reports.constants.js";
import { toAiReport, toAiReportRow } from "./ai-report-row.mapper.js";

/** 트랜잭션은 CLS로 전파된다. jsonb 칸의 파싱은 행 매퍼가 소유한다. */
@Injectable()
export class DrizzleAiReportRepository extends AiReportRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    super();
    this.#transactionHost = transactionHost;
  }

  async nextId(): Promise<AiReportId> {
    return AiReportId.reconstitute(await nextSequenceValue(this.#db, aiReport.id));
  }

  async save(report: AiReport): Promise<void> {
    const row = toAiReportRow(report);
    try {
      await this.#db
        .insert(aiReport)
        .values(row)
        .onConflictDoUpdate({ target: aiReport.id, set: row });
    } catch (error) {
      // AiReport_userId_type_year_period_key: 같은 주기 리포트를 다른 실행이 먼저 저장했다
      if (isUniqueConstraintViolation(error)) {
        throw duplicateAiReport();
      }
      throw error;
    }
  }

  async findByIdAndUserId(reportId: AiReportId, userId: UserId): Promise<AiReport | null> {
    const row = await this.#db.query.aiReport.findFirst({
      where: { id: reportId.value, userId: userId.value },
    });
    return row == null ? null : toAiReport(row);
  }

  async findLatest(userId: UserId, type: ReportType): Promise<AiReport | null> {
    const row = await this.#db.query.aiReport.findFirst({
      where: { userId: userId.value, type },
      orderBy: { generatedAt: "desc", id: "desc" },
    });
    return row == null ? null : toAiReport(row);
  }

  async findEarliest(userId: UserId): Promise<AiReport | null> {
    const row = await this.#db.query.aiReport.findFirst({
      where: { userId: userId.value },
      orderBy: { generatedAt: "asc", id: "asc" },
    });
    return row == null ? null : toAiReport(row);
  }

  async findEarliestId(userId: UserId): Promise<AiReportId | null> {
    const row = await this.#db.query.aiReport.findFirst({
      columns: { id: true },
      where: { userId: userId.value },
      orderBy: { generatedAt: "asc", id: "asc" },
    });
    return row == null ? null : AiReportId.reconstitute(row.id);
  }

  async listByUserId(params: {
    readonly userId: UserId;
    readonly type: ReportType | null;
    readonly afterReportId: AiReportId | null;
    readonly limit: number;
  }): Promise<AiReport[]> {
    const { userId, type, afterReportId, limit } = params;
    const anchor =
      afterReportId == null
        ? null
        : await this.#db.query.aiReport.findFirst({
            columns: { id: true, generatedAt: true },
            where: { id: afterReportId.value, userId: userId.value },
          });
    if (afterReportId != null && anchor == null) {
      return [];
    }

    const rows = await this.#db
      .select()
      .from(aiReport)
      .where(
        and(
          eq(aiReport.userId, userId.value),
          type == null ? undefined : eq(aiReport.type, type),
          anchor == null
            ? undefined
            : tupleLessThan([aiReport.generatedAt, aiReport.id], [anchor.generatedAt, anchor.id]),
        ),
      )
      .orderBy(desc(aiReport.generatedAt), desc(aiReport.id))
      .limit(limit);
    return rows.map(toAiReport);
  }

  async existsForPeriod(params: {
    readonly userId: UserId;
    readonly type: ReportType;
    readonly year: number;
    readonly period: number;
  }): Promise<boolean> {
    const count = await this.#db.$count(
      aiReport,
      and(
        eq(aiReport.userId, params.userId.value),
        eq(aiReport.type, params.type),
        eq(aiReport.year, params.year),
        eq(aiReport.period, params.period),
      ),
    );
    return count > 0;
  }

  get #db() {
    return this.#transactionHost.tx;
  }
}
