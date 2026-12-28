import { DateClock } from "#test/doubles/platform/date-clock";
import { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";

import { ReportGenerationProcessor } from "./report-generation.processor.js";

class RecordingGenerateReport {
  readonly inputs: Array<{ readonly isFinalAttempt?: boolean }> = [];
  async execute(input: { readonly isFinalAttempt?: boolean }) {
    this.inputs.push(input);
    return null;
  }
}

const generateJob = {
  name: "generate-report",
  data: { userId: "user-1", timezone: "Asia/Seoul", locale: "ko", reportType: "WEEKLY" },
} as const;

function createProcessor(generateReport: RecordingGenerateReport, dispatched: string[] = []) {
  return new ReportGenerationProcessor(
    generateReport,
    new DateClock(),
    {
      dispatchReports: async (type) => {
        dispatched.push(type);
      },
    },
    new InMemoryJobQueue(),
  );
}

describe("ReportGenerationProcessor", () => {
  it("월간 발송 작업은 개별 리포트 생성 대신 월간 대상을 선정한다", async () => {
    // Given
    const dispatched: string[] = [];
    const generate = new RecordingGenerateReport();
    const processor = createProcessor(generate, dispatched);

    // When
    await processor.process({ name: "dispatch-reports", data: { reportType: "MONTHLY" } });

    // Then
    expect(dispatched).toEqual(["MONTHLY"]);
    expect(generate.inputs).toHaveLength(0);
  });

  it.each([
    { attempt: 1, isFinalAttempt: false },
    { attempt: 3, isFinalAttempt: false },
    { attempt: 4, isFinalAttempt: true },
  ])(
    "[$attempt]번째 시도는 마지막 시도 여부 [$isFinalAttempt]로 생성한다",
    async ({ attempt, isFinalAttempt }) => {
      // Given
      const generateReport = new RecordingGenerateReport();
      const processor = createProcessor(generateReport);
      // When
      await processor.process(generateJob, attempt);
      // Then
      expect(generateReport.inputs).toEqual([expect.objectContaining({ isFinalAttempt })]);
    },
  );

  it("시도 번호 없이 직접 실행하면 마지막 시도로 보고 폴백까지 허용한다", async () => {
    // Given
    const generateReport = new RecordingGenerateReport();
    const processor = createProcessor(generateReport);
    // When
    await processor.process(generateJob);
    // Then
    expect(generateReport.inputs).toEqual([expect.objectContaining({ isFinalAttempt: true })]);
  });
});
