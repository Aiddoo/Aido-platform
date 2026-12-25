import { DuplicateAiReportError } from "#api/modules/ai-assistance/ai-reports/application/ai-reports.errors";
import type { AiReportRepositoryPort } from "#api/modules/ai-assistance/ai-reports/application/ports/ai-report.repository.port";
import type {
  AiReport,
  AiReportPrimitives,
} from "#api/modules/ai-assistance/ai-reports/domain/ai-report.aggregate";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  AI_REPORT_FIXTURE_NOW,
  AI_REPORT_FIXTURE_OTHER_USER_ID,
  AI_REPORT_FIXTURE_USER_ID,
  createAiReportFixture,
} from "#test/fixtures/ai-assistance/ai-report.fixture";

const USER_ID = UserId.reconstitute(AI_REPORT_FIXTURE_USER_ID);
const OTHER_USER_ID = UserId.reconstitute(AI_REPORT_FIXTURE_OTHER_USER_ID);

async function saveReport(
  repository: AiReportRepositoryPort,
  overrides: Partial<AiReportPrimitives> = {},
): Promise<AiReport> {
  const report = createAiReportFixture({ id: (await repository.nextId()).value, ...overrides });
  await repository.save(report);
  return report;
}

export function describeAiReportRepositoryContract(
  createRepository: () => Promise<AiReportRepositoryPort>,
): void {
  describe("AI 리포트 저장소 계약", () => {
    it("저장한 리포트는 날짜별 값이 없는 옛 리포트까지 주인에게만 모든 값을 그대로 돌려준다", async () => {
      // Given
      const repository = await createRepository();
      const report = await saveReport(repository);
      const legacy = await saveReport(repository, { period: 9, dailyCompletions: null });

      // When
      const found = await repository.findByIdAndUserId(report.id, USER_ID);
      const foundLegacy = await repository.findByIdAndUserId(legacy.id, USER_ID);
      const foreign = await repository.findByIdAndUserId(report.id, OTHER_USER_ID);

      // Then
      expect(found?.toPrimitives()).toEqual(report.toPrimitives());
      expect(foundLegacy?.toPrimitives()).toEqual(legacy.toPrimitives());
      expect(foreign).toBeNull();
    });

    it("같은 사용자·종류·주기의 다른 리포트를 저장하면 중복 오류이고 처음 리포트가 남는다", async () => {
      // Given
      const repository = await createRepository();
      const first = await saveReport(repository, { period: 11 });

      // When
      const duplicate = saveReport(repository, { period: 11, aiSummary: "나중 요약" });

      // Then
      await expect(duplicate).rejects.toBeInstanceOf(DuplicateAiReportError);
      expect(
        await repository.existsForPeriod({
          userId: USER_ID,
          type: "WEEKLY",
          year: 2026,
          period: 11,
        }),
      ).toBe(true);
      expect((await repository.findLatest(USER_ID, "WEEKLY"))?.id.value).toBe(first.id.value);
    });

    it("최신 리포트와 목록은 분석 시각이 늦은 순서이고 같은 시각이면 id가 큰 쪽이 먼저다", async () => {
      // Given
      const repository = await createRepository();
      const older = await saveReport(repository, { period: 8 });
      const tiedLow = await saveReport(repository, {
        period: 9,
        generatedAt: AI_REPORT_FIXTURE_NOW.add({ hours: 1 }),
      });
      const tiedHigh = await saveReport(repository, {
        period: 10,
        generatedAt: AI_REPORT_FIXTURE_NOW.add({ hours: 1 }),
      });
      const monthly = await saveReport(repository, {
        type: "MONTHLY",
        period: 3,
        generatedAt: AI_REPORT_FIXTURE_NOW.add({ hours: 2 }),
      });
      await saveReport(repository, { userId: AI_REPORT_FIXTURE_OTHER_USER_ID, period: 12 });

      // When
      const latestWeekly = await repository.findLatest(USER_ID, "WEEKLY");
      const weekly = await repository.listByUserId({
        userId: USER_ID,
        type: "WEEKLY",
        afterReportId: null,
        limit: 10,
      });
      const all = await repository.listByUserId({
        userId: USER_ID,
        type: null,
        afterReportId: null,
        limit: 3,
      });

      // Then
      expect(latestWeekly?.id.value).toBe(tiedHigh.id.value);
      expect(weekly.map((report) => report.id.value)).toEqual([
        tiedHigh.id.value,
        tiedLow.id.value,
        older.id.value,
      ]);
      expect(all.map((report) => report.id.value)).toEqual([
        monthly.id.value,
        tiedHigh.id.value,
        tiedLow.id.value,
      ]);
    });

    it("가장 이른 리포트는 종류를 가리지 않고 분석 시각, id가 작은 순서로 고르며 남의 것은 보지 않는다", async () => {
      // Given
      const repository = await createRepository();
      const early = AI_REPORT_FIXTURE_NOW.subtract({ hours: 1 });
      await saveReport(repository, { period: 8 });
      const tiedLow = await saveReport(repository, {
        type: "MONTHLY",
        period: 2,
        generatedAt: early,
      });
      await saveReport(repository, { period: 9, generatedAt: early });

      // When
      const earliest = await repository.findEarliest(USER_ID);
      const earliestId = await repository.findEarliestId(USER_ID);
      const none = await repository.findEarliest(OTHER_USER_ID);
      const noneId = await repository.findEarliestId(OTHER_USER_ID);

      // Then
      expect(earliest?.id.value).toBe(tiedLow.id.value);
      expect(earliestId?.value).toBe(tiedLow.id.value);
      expect(none).toBeNull();
      expect(noneId).toBeNull();
    });

    it("커서 뒤 목록은 같은 분석 시각도 빠뜨리거나 되풀이하지 않고 잇고, 남의 커서면 비어 있다", async () => {
      // Given
      const repository = await createRepository();
      const older = await saveReport(repository, { period: 8 });
      const later = AI_REPORT_FIXTURE_NOW.add({ hours: 1 });
      const tiedLow = await saveReport(repository, { period: 9, generatedAt: later });
      const tiedHigh = await saveReport(repository, { period: 10, generatedAt: later });
      await saveReport(repository, { type: "MONTHLY", period: 2 });
      const foreign = await saveReport(repository, {
        userId: AI_REPORT_FIXTURE_OTHER_USER_ID,
        period: 12,
        generatedAt: later,
      });

      // When
      const listWeeklyAfter = async (cursor: AiReport) => {
        const reports = await repository.listByUserId({
          userId: USER_ID,
          type: "WEEKLY",
          afterReportId: cursor.id,
          limit: 10,
        });
        return reports.map((report) => report.id.value);
      };
      const afterFirst = await listWeeklyAfter(tiedHigh);
      const afterLast = await listWeeklyAfter(older);
      const afterForeign = await listWeeklyAfter(foreign);

      // Then
      expect(afterFirst).toEqual([tiedLow.id.value, older.id.value]);
      expect(afterLast).toEqual([]);
      expect(afterForeign).toEqual([]);
    });

    it("다른 주기·종류·사용자의 리포트는 그 주기 존재로 세지 않는다", async () => {
      // Given
      const repository = await createRepository();
      await saveReport(repository, { period: 10 });
      await saveReport(repository, { type: "MONTHLY", period: 11 });
      await saveReport(repository, { userId: AI_REPORT_FIXTURE_OTHER_USER_ID, period: 11 });

      // When
      const exists = await repository.existsForPeriod({
        userId: USER_ID,
        type: "WEEKLY",
        year: 2026,
        period: 11,
      });

      // Then
      expect(exists).toBe(false);
    });
  });
}
