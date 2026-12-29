import { ErrorCode } from "@aido/api/errors";
import { PLAN_CATALOG, type SupportedLocale } from "@aido/api/vocabulary";
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import { AiDataSharingConsentGuard } from "#api/modules/ai-assistance/parsed-drafts/ai-assistance-parsed-drafts-http.public";
import {
  CurrentUser,
  type CurrentUserPayload,
} from "#api/modules/identity/sessions/identity-sessions-http.public";
import { ApiPlanningLocaleHeaders } from "#api/modules/voice/plan-applications/voice-plan-applications-http.public";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { ClientAbortSignal } from "#api/platform/http/decorators/client-abort-signal.decorator";
import { IdempotencyKey } from "#api/platform/http/decorators/idempotency-key.decorator";
import { Locale } from "#api/platform/http/decorators/locale.decorator";
import { Timezone } from "#api/platform/http/decorators/timezone.decorator";
import { AppVersion } from "#api/platform/http/request-client/request-client.decorator";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiErrorResponse } from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiIdempotencyKeyHeader } from "#api/platform/http/swagger/decorators/api-header.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";
import { RateLimit } from "#api/platform/throttle/rate-limits";

import { DigestVoiceNoteUseCase } from "../../../application/use-cases/digest-voice-note.use-case.js";
import { VoiceDigestRateLimits } from "../voice-digests.rate-limits.js";
import { toVoiceNoteDigestResponse } from "./voice-note-response.mapper.js";
import { VoiceNoteDigestRequestDto, VoiceNoteDigestResponseDto } from "./voice-note.dto.js";

const { maxCharacters } = PLAN_CATALOG.VOICE_NOTE.perUse;

@ApiTags(SWAGGER_TAGS.VOICE)
@ApiBearerAuth()
@Controller({ path: "voice-notes", version: API_VERSION.V1 })
export class VoiceNoteController {
  readonly #digestVoiceNote: DigestVoiceNoteUseCase;

  constructor(digestVoiceNote: DigestVoiceNoteUseCase) {
    this.#digestVoiceNote = digestVoiceNote;
  }

  @Post("digest")
  @HttpCode(HttpStatus.OK)
  @UseGuards(AiDataSharingConsentGuard)
  @RateLimit(VoiceDigestRateLimits.digest)
  @ApiIdempotencyKeyHeader()
  @ApiPlanningLocaleHeaders()
  @ApiDoc({
    summary: "녹음 전사를 요약·핵심 내용·실행 계획으로 정리",
    operationId: "digestVoiceNote",
    description: `기기가 전사한 글자만 받습니다. 서버는 녹음도 전사 글자도 저장하지 않습니다.

## 📏 길이
한 번에 보낼 수 있는 글자 수는 무료 ${maxCharacters.free.toLocaleString("ko-KR")}자, 프리미엄 ${maxCharacters.premium.toLocaleString("ko-KR")}자입니다(넘으면 AI_1312). 본문은 256KB까지입니다(넘으면 413). 프롬프트에서 길어지는 글자(\`<\`·\`>\`·\`&\`·따옴표·줄바꿈)는 늘어난 길이로 셉니다.

## 🚫 사용량
말로 메모하기: 무료 월 ${PLAN_CATALOG.VOICE_NOTE.free}회, 프리미엄 넉넉하게(월 ${PLAN_CATALOG.VOICE_NOTE.fairUse.premium}회까지, 넘으면 AI_1313). 요약이나 핵심 내용을 돌려주면 할 일이 0개여도 1회를 씁니다. 실패하거나 돌려줄 내용이 전혀 없으면 차감하지 않습니다(\`charged\`). 분당 ${VoiceDigestRateLimits.digest.limitPerMinute}회, 하루 ${VoiceDigestRateLimits.digest.limitPerDay}회까지 보낼 수 있습니다.

## 🔁 재시도
같은 \`Idempotency-Key\`는 한 번만 차감합니다. 처리 중이면 AI_1314, 결과를 잃었으면 추가 차감 없이 다시 만들고, 내용이 다르면 AI_1318입니다. 앞서 받은 요청이면 그 사이 구독이 끝났어도 결과를 돌려줍니다.

## 🔔 화면을 닫아도 정리 (2.0.0+)
\`notifyWhenDone\`을 보내면 앱이 연결을 끊어도 끝까지 정리하고, 처음 끝났을 때 \`VOICE_NOTE_DIGEST_READY\` 알림을 보냅니다. 같은 키로 다시 보내면 결과를 받습니다. 보내지 않으면 연결이 끊길 때 멈추고 환불합니다.`,
  })
  @ApiSuccessResponse({ type: VoiceNoteDigestResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1316 })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1311 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1314 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1302 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1312 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1318 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1313 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1310 })
  @ApiErrorResponse({ errorCode: ErrorCode.AI_1301 })
  async digest(
    @CurrentUser() user: CurrentUserPayload,
    @Body({ schema: VoiceNoteDigestRequestDto }) dto: VoiceNoteDigestRequestDto,
    @IdempotencyKey() idempotencyKey: string,
    @Timezone({ preserveIfMissing: true }) timezone: string | undefined,
    @Locale() requestedLocale: SupportedLocale | null,
    @AppVersion() appVersion: string | undefined,
    @ClientAbortSignal() signal: AbortSignal,
  ): Promise<VoiceNoteDigestResponseDto> {
    const digested = await this.#digestVoiceNote.execute({
      userId: user.userId,
      text: dto.text,
      durationSeconds: dto.durationSeconds,
      segments: dto.segments,
      idempotencyKey,
      timezone,
      requestedLocale,
      spokenAt: dto.spokenAt == null ? null : Temporal.Instant.from(dto.spokenAt),
      appVersion,
      notifyWhenDone: dto.notifyWhenDone ?? null,
      signal,
    });
    return toVoiceNoteDigestResponse(digested);
  }
}
