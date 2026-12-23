import { range } from "es-toolkit";

import { ApplicationException } from "#api/shared/application/application.exception";
import { InMemoryAiReportRepository } from "#test/doubles/ai-assistance/in-memory-ai-report.repository";
import { StubUserLocalePreferenceReader } from "#test/doubles/ai-assistance/stub-ai-parsing-readers";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import {
  AI_REPORT_FIXTURE_NOW,
  AI_REPORT_FIXTURE_USER_ID,
  createAiReportFixture,
} from "#test/fixtures/ai-assistance/ai-report.fixture";

import { ListReportsUseCase, type ListReportsQuery } from "./list-reports.use-case.js";

/** 주간 리포트 셋. id가 클수록 늦게 만들었다 */
function setup(options: { readonly entitled?: boolean } = {}) {
  const useCase = new ListReportsUseCase({
    aiReportRepository: new InMemoryAiReportRepository(
      range(1, 4).map((id) =>
        createAiReportFixture({
          id,
          period: id,
          generatedAt: AI_REPORT_FIXTURE_NOW.add({ hours: id }),
        }),
      ),
    ),
    entitlementReader: { can: async () => options.entitled ?? true },
    localePreferenceReader: new StubUserLocalePreferenceReader(),
    clock: new FixedClock(AI_REPORT_FIXTURE_NOW),
  });
  return async (query: Omit<ListReportsQuery, "userId">) => {
    const { page } = await useCase.execute({ userId: AI_REPORT_FIXTURE_USER_ID, ...query });
    return { ids: page.items.map((report) => report.id.value), pagination: page.pagination };
  };
}

describe("ListReportsUseCase", () => {
  it("커서 없이 부르면 최신부터 limit개를 주고, 남은 리포트는 커서로 이어 받는다", async () => {
    // Given
    const listReports = setup();

    // When
    const first = await listReports({ type: "WEEKLY", limit: 2 });
    const next = await listReports({ type: "WEEKLY", limit: 2, cursor: 2 });

    // Then
    expect(first).toEqual({ ids: [3, 2], pagination: { nextCursor: 2, hasNext: true, size: 2 } });
    expect(next).toEqual({ ids: [1], pagination: { nextCursor: null, hasNext: false, size: 2 } });
  });

  it("프리미엄이 아니면 커서가 있어도 거절한다", async () => {
    // Given
    const listReports = setup({ entitled: false });

    // When
    const listing = listReports({ limit: 2, cursor: 2 });

    // Then
    await expect(listing).rejects.toBeInstanceOf(ApplicationException);
  });
});
