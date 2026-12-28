import { resolveSupportedLocale } from "@aido/api/vocabulary";
import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import { runInBackground } from "#api/platform/jobs/non-blocking-init";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { JobQueuePort } from "#api/shared/application/ports/job-queue.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";
import { instantToDate } from "#api/shared/domain/time/instant";
import { resolveDeliveryTimezone } from "#api/shared/domain/time/timezone-name";

import { AiGenerationLogEvent } from "../../../ai-generations/application/ai-generations.log-events.js";
import { ReportRecipientReaderPort } from "../../application/ports/report-recipient.reader.port.js";
import type { ReportType } from "../../domain/ai-reports.constants.js";
import {
  isInReportDispatchWindow,
  reportDispatchPeriodId,
} from "../../domain/report-dispatch-window.domain-service.js";
import { AI_REPORT_QUEUE, AiReportJobKey, AiReportJobName } from "./ai-report.queue.js";

const ENQUEUE_BATCH_SIZE = 50;

@Injectable()
export class ReportGenerationScheduler implements OnModuleInit {
  readonly #logger = new Logger(ReportGenerationScheduler.name);

  readonly #reader: ReportRecipientReaderPort;
  readonly #jobQueue: Pick<JobQueuePort, "registerSchedules" | "enqueueMany">;
  readonly #clock: ClockPort;

  schedulerRegistration: Promise<void> = Promise.resolve();

  constructor(reader: ReportRecipientReaderPort, jobQueue: JobQueuePort, clock: ClockPort) {
    this.#reader = reader;
    this.#jobQueue = jobQueue;
    this.#clock = clock;
  }

  onModuleInit(): void {
    this.schedulerRegistration = runInBackground(
      this.#logger,
      "Report generation scheduler registration",
      async () => {
        await this.#jobQueue.registerSchedules(AI_REPORT_QUEUE);
        this.#logger.log({
          event: AiGenerationLogEvent.JOB_SCHEDULED,
          queueName: AI_REPORT_QUEUE.name,
        });
      },
    );
  }

  /**
   * 로컬 디스패치 창에 든 대상 사용자만 per-user 잡으로 등록한다.
   * 창 안에서 매시 다시 실행돼도 사용자 로컬 주기의 멱등 키가 중복 등록을 막는다.
   */
  async dispatchReports(type: ReportType): Promise<void> {
    this.#logger.log({
      event: AiGenerationLogEvent.JOB_DISPATCH_STARTED,
      queueName: AI_REPORT_QUEUE.name,
      reportType: type,
    });

    const dispatchedAt = instantToDate(this.#clock.now());
    const pages = readRecipientPages(
      // 배치 도중 이용 권한이 만료될 수 있어 쪽마다 다시 판단한다.
      (page) => this.#reader.listRecipients({ ...page, at: this.#clock.now() }),
      (user) => user.userId.value,
      ENQUEUE_BATCH_SIZE,
    );

    const totalEnqueued = await sendRecipientPages(pages, async (batch) => {
      const due = batch.flatMap((user) => {
        const timezone = resolveDeliveryTimezone(user.timezone);
        return isInReportDispatchWindow(type, dispatchedAt, timezone) ? [{ user, timezone }] : [];
      });
      if (due.length === 0) {
        return 0;
      }
      await this.#jobQueue.enqueueMany(
        AI_REPORT_QUEUE,
        due.map(({ user, timezone }) => ({
          payload: {
            name: AiReportJobName.GENERATE,
            data: {
              userId: user.userId.value,
              timezone,
              locale: resolveSupportedLocale(user.locale),
              reportType: type,
            },
          },
          idempotencyKey: AiReportJobKey.generate(
            type,
            user.userId.value,
            reportDispatchPeriodId(type, dispatchedAt, timezone),
          ),
        })),
      );
      return due.length;
    });

    this.#logger.log({
      event: AiGenerationLogEvent.JOB_DISPATCH_COMPLETED,
      queueName: AI_REPORT_QUEUE.name,
      reportType: type,
      enqueuedCount: totalEnqueued,
    });
  }
}
