import { AI_SUGGESTION_LIMITS } from "@aido/api/vocabulary";
import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import { runInBackground } from "#api/platform/jobs/non-blocking-init";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { JobQueuePort } from "#api/shared/application/ports/job-queue.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";

import { AiGenerationLogEvent } from "../../../ai-generations/application/ai-generations.log-events.js";
import { SuggestionCandidateReaderPort } from "../../application/ports/suggestion-candidate.reader.port.js";
import { DispatchSuggestionAnalysesUseCase } from "../../application/use-cases/dispatch-suggestion-analyses.use-case.js";
import {
  isInSuggestionDispatchWindow,
  resolveSuggestionTimezone,
} from "../../domain/suggestion-dispatch-window.domain-service.js";
import { AI_SUGGESTION_QUEUE } from "./ai-suggestion.queue.js";

const ENQUEUE_BATCH_SIZE = 50;

@Injectable()
export class SuggestionAnalysisScheduler implements OnModuleInit {
  readonly #logger = new Logger(SuggestionAnalysisScheduler.name);

  readonly #reader: SuggestionCandidateReaderPort;
  readonly #jobQueue: JobQueuePort;
  readonly #clock: ClockPort;
  readonly #dispatchAnalyses: Pick<DispatchSuggestionAnalysesUseCase, "execute">;

  schedulerRegistration: Promise<void> = Promise.resolve();

  constructor(
    reader: SuggestionCandidateReaderPort,
    jobQueue: JobQueuePort,
    clock: ClockPort,
    @Inject(DispatchSuggestionAnalysesUseCase)
    dispatchAnalyses: Pick<DispatchSuggestionAnalysesUseCase, "execute">,
  ) {
    this.#reader = reader;
    this.#jobQueue = jobQueue;
    this.#clock = clock;
    this.#dispatchAnalyses = dispatchAnalyses;
  }

  onModuleInit(): void {
    this.schedulerRegistration = runInBackground(
      this.#logger,
      "Suggestion analysis scheduler registration",
      async () => {
        await this.#jobQueue.registerSchedules(AI_SUGGESTION_QUEUE);
        this.#logger.log({
          event: AiGenerationLogEvent.JOB_SCHEDULED,
          queueName: AI_SUGGESTION_QUEUE.name,
        });
      },
    );
  }

  async dispatchAnalysis(): Promise<void> {
    this.#logger.log({
      event: AiGenerationLogEvent.JOB_DISPATCH_STARTED,
      queueName: AI_SUGGESTION_QUEUE.name,
    });

    const at = this.#clock.now();
    // planning Todo.startDate는 달력 날짜 칸이라 지금처럼 그 순간의 UTC 날짜와 비교한다
    const recentFrom = at
      .subtract({ hours: AI_SUGGESTION_LIMITS.ANALYSIS_PERIOD_DAYS * 24 })
      .toZonedDateTimeISO("UTC")
      .toPlainDate();
    const pages = readRecipientPages(
      (page) => this.#reader.listCandidates({ ...page, at, recentFrom }),
      (user) => user.userId.value,
      ENQUEUE_BATCH_SIZE,
    );

    const totalEnqueued = await sendRecipientPages(pages, async (batch) => {
      const targets = batch.flatMap((user) => {
        const timezone = resolveSuggestionTimezone(user.timezone);
        return isInSuggestionDispatchWindow({ at, timezone })
          ? [{ userId: user.userId, timezone }]
          : [];
      });
      return this.#dispatchAnalyses.execute({ targets });
    });

    this.#logger.log({
      event: AiGenerationLogEvent.JOB_DISPATCH_COMPLETED,
      queueName: AI_SUGGESTION_QUEUE.name,
      enqueuedCount: totalEnqueued,
    });
  }
}
