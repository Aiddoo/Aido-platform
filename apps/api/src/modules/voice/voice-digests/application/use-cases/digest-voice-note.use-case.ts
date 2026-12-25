import type { SupportedLocale } from "@aido/api/vocabulary";
import { omit } from "es-toolkit";

import type {
  AcceptedChargeQuery,
  MeteredFeatureQuotaReadModel,
  QuotaLedgerPort,
} from "#api/modules/access/quota-charges/access-quota-charges.public";
import type {
  ActionPlanGeneratorPort,
  VoiceNoteDigestGeneration,
} from "#api/modules/ai-assistance/action-plan-drafts/ai-assistance-action-plan-drafts.public";
import {
  fingerprintRequest,
  type ResolveRequestLocaleUseCase,
} from "#api/modules/ai-assistance/ai-generations/ai-assistance-ai-generations.public";
import type {
  ChargedGeneration,
  ChargeOutcome,
} from "#api/modules/ai-assistance/parsed-drafts/ai-assistance-parsed-drafts.public";
import {
  type ChargedPlanRunnerPort,
  countPlannedActions,
  type PlanningContextReaderPort,
  type PlanResultReplay,
  toActionPlanReadModel,
} from "#api/modules/voice/plan-applications/voice-plan-applications.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import { toErrorType } from "#api/shared/application/utils/error-message.util";
import { ErrorCodedException } from "#api/shared/domain/exceptions/error-coded.exception";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { VoiceDigest } from "../../domain/voice-digest.aggregate.js";
import { VOICE_NOTE_DURATION_TOLERANCE_SECONDS } from "../../domain/voice-digests.constants.js";
import { VoiceNoteId } from "../../domain/voice-note-id.vo.js";
import { type TranscriptSegment, VoiceTranscript } from "../../domain/voice-transcript.vo.js";
import type {
  VoiceDigestNotifierPort,
  VoiceDigestReadyNotice,
} from "../ports/voice-digest-notifier.port.js";
import type { VoiceDigestResult } from "../ports/voice-digest-result-replay.port.js";
import type { VoiceDigestReadModel } from "../read-models/voice-digest.read-model.js";
import { VoiceDigestAlerts } from "../voice-digests.alerts.js";
import { voiceNoteTooLong } from "../voice-digests.errors.js";
import { VoiceDigestLogEvent } from "../voice-digests.log-events.js";

export interface DigestVoiceNoteCommand {
  readonly userId: string;
  readonly text: string;
  readonly durationSeconds: number;
  readonly segments: readonly TranscriptSegment[];
  readonly idempotencyKey: string;
  /** X-Timezone 헤더. 없으면 저장된 사용자 시간대를 쓴다. */
  readonly timezone: string | undefined;
  /** Accept-Language 헤더가 고른 언어. null이면 저장된 사용자 언어를 쓴다(ResolveRequestLocaleUseCase). */
  readonly requestedLocale: SupportedLocale | null;
  /** 앱이 보낸 말한 시각. 날짜를 이 시각으로 읽는다. 없으면 요청을 받은 시각이다. */
  readonly spokenAt: Temporal.Instant | null;
  /** X-App-Version. 메모 카드를 줄지 정한다. */
  readonly appVersion: string | undefined;
  /** 처음 정리를 마치면 이 녹음으로 가는 알림을 보낸다. null이면 보내지 않는다. */
  readonly notifyWhenDone: { readonly noteId: string } | null;
  /** 앱이 연결을 끊었는지. 알림을 부탁하지 않은 요청만 이때 AI 호출을 멈추고 환불한다. */
  readonly signal?: AbortSignal;
}

export interface DigestedVoiceNote extends VoiceDigestReadModel {
  /** 이 요청을 반영한 VOICE_NOTE 한도. 결과는 주되 한도를 읽지 못했으면 null이다 */
  readonly featureQuota: MeteredFeatureQuotaReadModel | null;
  readonly charged: boolean;
}

interface DigestVoiceNoteDependencies {
  readonly runner: Pick<ChargedPlanRunnerPort, "run">;
  readonly quota: Pick<QuotaLedgerPort, "read" | "hasAcceptedCharge">;
  readonly generator: Pick<ActionPlanGeneratorPort, "digestVoiceNote">;
  readonly contextReader: Pick<PlanningContextReaderPort, "read">;
  readonly requestLocaleResolver: Pick<ResolveRequestLocaleUseCase, "execute">;
  readonly replay: PlanResultReplay<VoiceDigestResult>;
  readonly notifier: VoiceDigestNotifierPort;
  readonly clock: ClockPort;
  readonly alert: Pick<OperationalAlertPort, "raise">;
  readonly logger: Pick<ApplicationLoggerPort, "log" | "warn">;
}

/** 요약·핵심 내용도 결과이므로 할 일이 0개여도 횟수를 쓴다. 돌려줄 내용이 전혀 없을 때만 환불한다. */
function resolveChargeOutcome(digest: VoiceNoteDigestGeneration): ChargeOutcome {
  return digest.isEmpty ? "EMPTY" : "CHARGE";
}

/** 긴 전사 → 제목·요약·핵심 내용·실행 계획. 전사 글자는 요청이 끝나면 어디에도 남지 않는다. */
export class DigestVoiceNoteUseCase {
  readonly #dependencies: DigestVoiceNoteDependencies;

  constructor(dependencies: DigestVoiceNoteDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(input: DigestVoiceNoteCommand): Promise<DigestedVoiceNote> {
    const { userId, text, durationSeconds, segments, idempotencyKey } = input;
    const owner = UserId.reconstitute(userId);
    const startedAt = this.#dependencies.clock.now().epochMilliseconds;
    const transcript = VoiceTranscript.create({ text, durationSeconds, segments });
    // 무엇을 정리할지만 해시에 넣는다. 말한 시각·알림 여부가 달라도 같은 요청이다
    const charge = {
      userId: owner,
      feature: "VOICE_NOTE",
      reason: "voice-note-digest",
      idempotencyKey,
      requestHash: fingerprintRequest(userId, { text, durationSeconds, segments }),
    } as const;
    const logFields = {
      userId,
      characterCount: transcript.characterCount,
      segmentCount: segments.length,
      durationSeconds,
    };
    // 다 되면 알려 달라고 했으면 화면을 닫거나 인터넷이 끊겨도 끝까지 정리한다
    const signal = input.notifyWhenDone == null ? input.signal : undefined;
    try {
      await this.#assertWithinPerUseLimit(transcript, charge);

      const { timezone, locale } = await this.#dependencies.requestLocaleResolver.execute(
        owner,
        input,
      );
      const { result, charged, featureQuota, isFirstCommit } =
        await this.#dependencies.runner.run<VoiceDigestResult>({
          ...charge,
          replay: this.#dependencies.replay,
          signal,
          generate: () =>
            this.#generate(transcript, {
              userId: owner,
              timezone,
              locale,
              spokenAt: input.spokenAt,
              appVersion: input.appVersion,
              signal,
            }),
        });
      const plannedActions = countPlannedActions(result.plan);
      this.#dependencies.logger.log({
        event: VoiceDigestLogEvent.DIGEST_COMPLETED,
        ...logFields,
        ...plannedActions,
        keyPointCount: result.keyPoints.length,
        model: result.model,
        latencyMs: this.#dependencies.clock.now().epochMilliseconds - startedAt,
        quotaCharged: charged,
      });
      if (isFirstCommit && input.notifyWhenDone != null) {
        await this.#notifyReady({
          userId: owner,
          locale,
          noteId: VoiceNoteId.reconstitute(input.notifyWhenDone.noteId),
          hasTodo: plannedActions.todoCount > 0,
        });
      }
      return { ...omit(result, ["model"]), featureQuota, charged };
    } catch (error) {
      this.#dependencies.logger.warn({
        event: VoiceDigestLogEvent.DIGEST_FAILED,
        ...logFields,
        latencyMs: this.#dependencies.clock.now().epochMilliseconds - startedAt,
        ...(error instanceof ErrorCodedException
          ? { errorCode: error.errorCode }
          : { errorType: toErrorType(error) }),
      });
      throw error;
    }
  }

  /** 정리는 이미 끝나 횟수를 확정했다. 알리지 못해도 결과를 돌려주고 앱이 다시 열 때 같은 키로 받는다. */
  async #notifyReady(notice: VoiceDigestReadyNotice): Promise<void> {
    try {
      await this.#dependencies.notifier.notifyReady(notice);
    } catch (error) {
      this.#dependencies.logger.warn({
        event: VoiceDigestLogEvent.READY_NOTICE_FAILED,
        userId: notice.userId.value,
        errorType: toErrorType(error),
      });
    }
  }

  /**
   * 등급별 상한은 access가 계산해 준 값만 쓴다. 차감 전에 막아 횟수를 쓰지 않는다.
   * 앞서 받아 준 요청은 그 사이 구독이 끝났어도 다시 막지 않아 이미 쓴 횟수의 결과를 받는다.
   */
  async #assertWithinPerUseLimit(
    transcript: VoiceTranscript,
    charge: AcceptedChargeQuery,
  ): Promise<void> {
    const featureQuota = await this.#dependencies.quota.read(charge.userId, charge.feature);
    const { perUse } = featureQuota;
    if (perUse == null) {
      return;
    }
    const isTooLong = transcript.exceeds(perUse);
    const isOverDuration = transcript.exceedsDuration({
      maxSeconds: perUse.maxSeconds,
      toleranceSeconds: VOICE_NOTE_DURATION_TOLERANCE_SECONDS,
    });
    if (!isTooLong && !isOverDuration) {
      return;
    }
    if (await this.#dependencies.quota.hasAcceptedCharge(charge)) {
      return;
    }
    if (isOverDuration) {
      // 1.15.1 이하 앱이 있어 거절하지 않고 경보만 올린다. 그 앱의 활성 비율이 기준 아래면 지운다(compatibility.md)
      this.#dependencies.alert.raise({
        ...VoiceDigestAlerts.DURATION_OVER_LIMIT,
        details: {
          durationSeconds: transcript.durationSeconds,
          maxSeconds: perUse.maxSeconds,
        },
      });
    }
    if (isTooLong) {
      throw voiceNoteTooLong(featureQuota, transcript.characterCount, perUse.maxCharacters);
    }
  }

  async #generate(
    transcript: VoiceTranscript,
    request: {
      readonly userId: UserId;
      readonly timezone: string;
      readonly locale: SupportedLocale;
      readonly spokenAt: Temporal.Instant | null;
      readonly appVersion: string | undefined;
      readonly signal?: AbortSignal;
    },
  ): Promise<ChargedGeneration<VoiceDigestResult>> {
    const { contextReader, generator } = this.#dependencies;
    const { userId, timezone, locale, spokenAt, appVersion, signal } = request;
    const context = await contextReader.read(userId, timezone);
    const generation = await generator.digestVoiceNote({
      userId,
      timezone,
      locale,
      transcript: transcript.text,
      sentences: transcript.segments,
      categories: context.categories,
      upcomingTodos: context.upcomingTodos,
      spokenAt,
      appVersion,
      signal,
    });
    const { title, summary, keyPoints } = VoiceDigest.create({
      transcript,
      title: generation.title,
      summary: generation.summary,
      keyPoints: generation.keyPoints,
    }).toPrimitives();
    return {
      result: {
        title,
        summary,
        keyPoints,
        plan: toActionPlanReadModel(generation.plan, context.upcomingTodos),
        model: generation.meta.model,
      },
      outcome: resolveChargeOutcome(generation),
    };
  }
}
