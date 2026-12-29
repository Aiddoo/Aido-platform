import { IDEMPOTENCY_KEY_HEADER } from '@aido/api/vocabulary';
import type { ApiError } from '@src/core/errors/api-error';
import type { Result } from '@src/core/errors/result';
import type { HttpClient } from '@src/core/ports/http-client';
import { MINUTE_MS, SECOND_MS } from '@src/shared/constants/time-units';
import { parseApiResponse } from '@src/shared/errors/parse-api-response';

import type { PlannedTodo } from '../domains/planned-action.model';
import type { VoiceNoteDigestResult } from '../domains/voice-note-digest.model';
import type {
  AppliedPlanResult,
  QuickPlanResult,
  VoicePlanSource,
} from '../domains/voice-plan.model';
import type { CreateQuickPlanInput } from '../schemas/quick-plan-request.schema';
import type { VoiceNoteDigestInput } from '../schemas/voice-note-digest-request.schema';
import {
  appliedPlanEnvelopeSchema,
  lenientQuickPlanResponseSchema,
  lenientVoiceNoteDigestResponseSchema,
} from '../schemas/voice-plan-response.schema';
import {
  toAppliedPlanResult,
  toApplyActionPlanRequest,
  toQuickPlanRequest,
  toQuickPlanResult,
  toVoiceNoteDigestRequest,
  toVoiceNoteDigestResult,
} from './voice-plan.mapper';

// 서버 AI 제한(빠른 계획 24초, 노트 정리 45초)보다 길어야 앱이 먼저 끊지 않고 환불된 오류(charged:false)를 받는다
const QUICK_PLAN_TIMEOUT_MS = 30 * SECOND_MS;
const DIGEST_TIMEOUT_MS = MINUTE_MS;

interface QuickPlanRequestOptions {
  signal?: AbortSignal;
  /** 더 일찍 그만 기다린다. 끊으면 서버도 AI를 멈추고 차감하지 않는다 */
  timeoutMs?: number;
}

export class VoiceApi {
  readonly #httpClient: HttpClient;

  constructor(httpClient: HttpClient) {
    this.#httpClient = httpClient;
  }

  createQuickPlan = async (
    input: CreateQuickPlanInput,
    idempotencyKey: string,
    { signal, timeoutMs = QUICK_PLAN_TIMEOUT_MS }: QuickPlanRequestOptions = {},
  ): Promise<Result<QuickPlanResult, ApiError>> =>
    parseApiResponse(
      await this.#httpClient.post('v1/quick-plans', toQuickPlanRequest(input), {
        headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
        timeout: timeoutMs,
        ...(signal == null ? {} : { signal }),
      }),
      lenientQuickPlanResponseSchema,
      (dto) => toQuickPlanResult(dto, { planId: idempotencyKey, source: input.source }),
      '[VoiceApi] Invalid createQuickPlan response',
    );

  createVoiceNoteDigest = async (
    input: VoiceNoteDigestInput,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<Result<VoiceNoteDigestResult, ApiError>> =>
    parseApiResponse(
      await this.#httpClient.post('v1/voice-notes/digest', toVoiceNoteDigestRequest(input), {
        headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
        timeout: DIGEST_TIMEOUT_MS,
        ...(signal == null ? {} : { signal }),
      }),
      lenientVoiceNoteDigestResponseSchema,
      (dto) => toVoiceNoteDigestResult(dto, idempotencyKey),
      '[VoiceApi] Invalid createVoiceNoteDigest response',
    );

  /** 사용자가 확인한 행동만 저장한다. 차감 없음. 반복은 첫 회차만 돌려받고 목록을 다시 읽어 본다 */
  applyActionPlan = async (
    {
      source,
      actions,
      fallbackCategoryId,
    }: {
      source: VoicePlanSource;
      actions: readonly PlannedTodo[];
      fallbackCategoryId: number;
    },
    idempotencyKey: string,
  ): Promise<Result<AppliedPlanResult, ApiError>> =>
    parseApiResponse(
      await this.#httpClient.post(
        'v1/action-plans/apply',
        toApplyActionPlanRequest({ source, actions, fallbackCategoryId }),
        { headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } },
      ),
      appliedPlanEnvelopeSchema,
      toAppliedPlanResult,
      '[VoiceApi] Invalid applyActionPlan response',
    );
}
