import type { CurrentUserPayload } from "@aido/api/contracts/auth/v1";
import { ErrorCode } from "@aido/api/errors";
import { Body, Controller, Get, HttpCode, HttpStatus, Patch } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

import { CurrentUser } from "#api/modules/identity/sessions/presentation/http/decorators/current-user.decorator";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiErrorResponse } from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";

import { GetConsentUseCase } from "../../../application/use-cases/get-consent.use-case.js";
import { GetPreferenceUseCase } from "../../../application/use-cases/get-preference.use-case.js";
import { UpdateAiDataSharingConsentUseCase } from "../../../application/use-cases/update-ai-data-sharing-consent.use-case.js";
import { UpdateMarketingConsentUseCase } from "../../../application/use-cases/update-marketing-consent.use-case.js";
import { UpdateMarketingPushConsentUseCase } from "../../../application/use-cases/update-marketing-push-consent.use-case.js";
import { UpdatePreferenceUseCase } from "../../../application/use-cases/update-preference.use-case.js";
import {
  UpdateAiDataSharingConsentDto,
  UpdateMarketingConsentDto,
  UpdateMarketingPushConsentDto,
  UpdatePreferenceDto,
} from "./settings-request.dto.js";
import {
  ConsentResponseDto,
  UpdateAiDataSharingConsentResponseDto,
  PreferenceResponseDto,
  UpdateMarketingConsentResponseDto,
  UpdateMarketingPushConsentResponseDto,
  UpdatePreferenceResponseDto,
} from "./settings-response.dto.js";

@ApiTags(SWAGGER_TAGS.USER_AUTH)
@ApiBearerAuth()
@Controller({ path: "auth", version: API_VERSION.V1 })
export class SettingsController {
  readonly #getPreferenceUseCase: GetPreferenceUseCase;
  readonly #updatePreferenceUseCase: UpdatePreferenceUseCase;
  readonly #getConsentUseCase: GetConsentUseCase;
  readonly #updateMarketingConsentUseCase: UpdateMarketingConsentUseCase;
  readonly #updateMarketingPushConsentUseCase: UpdateMarketingPushConsentUseCase;
  readonly #updateAiDataSharingConsentUseCase: UpdateAiDataSharingConsentUseCase;

  constructor(
    getPreferenceUseCase: GetPreferenceUseCase,
    updatePreferenceUseCase: UpdatePreferenceUseCase,
    getConsentUseCase: GetConsentUseCase,
    updateMarketingConsentUseCase: UpdateMarketingConsentUseCase,
    updateMarketingPushConsentUseCase: UpdateMarketingPushConsentUseCase,
    updateAiDataSharingConsentUseCase: UpdateAiDataSharingConsentUseCase,
  ) {
    this.#getPreferenceUseCase = getPreferenceUseCase;
    this.#updatePreferenceUseCase = updatePreferenceUseCase;
    this.#getConsentUseCase = getConsentUseCase;
    this.#updateMarketingConsentUseCase = updateMarketingConsentUseCase;
    this.#updateMarketingPushConsentUseCase = updateMarketingPushConsentUseCase;
    this.#updateAiDataSharingConsentUseCase = updateAiDataSharingConsentUseCase;
  }

  @Get("preference")
  @ApiDoc({
    summary: "사용자 설정 조회",
    operationId: "getPushPreference",
    description: `사용자 설정(알림, 표시)을 조회합니다.

**인증 필요**: \`Authorization: Bearer {accessToken}\`

**설정 필드**
| 필드 | 타입 | 설명 |
|------|------|------|
| \`pushEnabled\` | boolean | 푸시 알림 전체 on/off |
| \`nightPushEnabled\` | boolean | 야간 푸시 동의 (21:00-08:00 사용자 로컬 시간). 사용자 지정 날씨 알림은 설정 시각을 우선 적용 |
| \`timezone\` | string | IANA 타임존 (e.g. "Asia/Seoul") |
| \`morningReminderHour\` | number | 아침 리마인더 시간 (0-11, 오전만 허용, 기본 8) |
| \`morningReminderMinute\` | number | 아침 리마인더 분 (0-59, 기본 0) |
| \`eveningReminderHour\` | number | 저녁 리마인더 시간 (12-23, 오후만 허용, 기본 19) |
| \`eveningReminderMinute\` | number | 저녁 리마인더 분 (0-59, 기본 0) |
| \`timeFormat\` | string | 시간 표시 형식 (TWELVE_HOUR: 12시간제, TWENTY_FOUR_HOUR: 24시간제, 기본 TWELVE_HOUR) |
| \`aiPushEnabled\` | boolean | AI 제안·주간·월간 리포트 푸시 on/off (1.16.0+, 기본 true). 꺼도 알림함 기록은 남음 |

**타임존**: 앱 실행 시 푸시 토큰 등록과 함께 자동 설정되며, 수동 변경도 가능합니다.

**리마인더 시간 커스텀**
- 사용자의 로컬 타임존 기준으로 동작
- 오전: 0:00-11:59, 오후: 12:00-23:59
- 1분 단위 설정 가능

**프리미엄 전용**: 아침/저녁 리마인더 시간 커스텀은 프리미엄 구독 사용자 전용. 무료 유저는 08:00/19:00 고정.`,
  })
  @ApiSuccessResponse({ type: PreferenceResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async getPreference(@CurrentUser() user: CurrentUserPayload): Promise<PreferenceResponseDto> {
    return this.#getPreferenceUseCase.execute({ userId: user.userId });
  }

  @Patch("preference")
  @HttpCode(HttpStatus.OK)
  @ApiDoc({
    summary: "사용자 설정 수정",
    operationId: "updatePushPreference",
    description: `사용자 설정을 수정합니다. 최소 1개 필드 필수.

**요청 Body (최소 1개 필수)**
| 필드 | 타입 | 설명 |
|------|------|------|
| \`pushEnabled\` | boolean? | 푸시 알림 전체 on/off |
| \`nightPushEnabled\` | boolean? | 야간 푸시 동의 (21:00-08:00). 사용자 지정 날씨 알림은 설정 시각을 우선 적용 |
| \`timezone\` | string? | IANA 타임존 (e.g. "Asia/Seoul") |
| \`morningReminderHour\` | number? | 아침 리마인더 시간 (0-11, 기본 8) |
| \`morningReminderMinute\` | number? | 아침 리마인더 분 (0-59, 기본 0) |
| \`eveningReminderHour\` | number? | 저녁 리마인더 시간 (12-23, 기본 19) |
| \`eveningReminderMinute\` | number? | 저녁 리마인더 분 (0-59, 기본 0) |
| \`timeFormat\` | string? | 시간 표시 형식 (TWELVE_HOUR | TWENTY_FOUR_HOUR) |
| \`aiPushEnabled\` | boolean? | AI 제안·주간·월간 리포트 푸시 on/off (1.16.0+). 꺼도 알림함 기록은 남음 |

**프리미엄 전용**: 리마인더 시간 변경은 프리미엄 구독 사용자만 가능. 무료 유저 시도 시 \`403 PREFERENCE_1701\`.

**시간 범위 검증**: 오전(0-11), 오후(12-23) 범위 밖 값은 \`400 PREFERENCE_1702\`.

**타임존 검증**: 유효하지 않은 IANA 타임존은 \`400 SYS_0002\`. 유효한 별칭은 정규 IANA 타임존으로 저장.

**주의**: 야간 푸시 허용 시 \`pushEnabled\`가 true여야 함. 사용자당 시간당 최대 15건.`,
  })
  @ApiSuccessResponse({ type: UpdatePreferenceResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.PREFERENCE_1701 })
  @ApiErrorResponse({ errorCode: ErrorCode.PREFERENCE_1702 })
  async updatePreference(
    @CurrentUser() user: CurrentUserPayload,
    @Body({ schema: UpdatePreferenceDto }) dto: UpdatePreferenceDto,
  ): Promise<UpdatePreferenceResponseDto> {
    return this.#updatePreferenceUseCase.execute({ ...dto, userId: user.userId });
  }

  @Get("consent")
  @ApiDoc({
    summary: "약관 동의 상태 조회",
    operationId: "getConsent",
    description: `현재 사용자의 약관 동의 상태를 조회합니다.

**응답 필드**
| 필드 | 타입 | 설명 |
|------|------|------|
| \`termsAgreedAt\` | string? | 서비스 이용약관 동의 시점 |
| \`privacyAgreedAt\` | string? | 개인정보처리방침 동의 시점 |
| \`agreedTermsVersion\` | string? | 동의한 약관 버전 |
| \`marketingAgreedAt\` | string? | 마케팅 수신 동의 시점 (null = 미동의/철회) |
| \`aiDataSharingDecision\` | string? | AI 데이터 처리 동의 상태 (AGREED / DECLINED / UNDECIDED, 1.13.0+) |
| \`aiDataSharingAgreedAt\` | string? | AI 데이터 처리 동의 시점 (null = 미동의/철회) |
| \`aiDataSharingConsentVersion\` | string? | 마지막으로 답한 AI 데이터 처리 안내 버전 |`,
  })
  @ApiSuccessResponse({ type: ConsentResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async getConsent(@CurrentUser() user: CurrentUserPayload): Promise<ConsentResponseDto> {
    return this.#getConsentUseCase.execute({ userId: user.userId });
  }

  @Patch("consent/marketing")
  @HttpCode(HttpStatus.OK)
  @ApiDoc({
    summary: "마케팅 수신 동의 변경",
    operationId: "updateMarketingConsent",
    description: `마케팅 수신 동의를 변경합니다.

**요청 Body**
| 필드 | 타입 | 설명 |
|------|------|------|
| \`agreed\` | boolean | true=동의, false=철회 |

**응답**
| 필드 | 타입 | 설명 |
|------|------|------|
| \`marketingAgreedAt\` | string? | 동의 시 현재 시점, 철회 시 null |
| \`marketingWithdrawnAt\` | string? | 철회를 처리한 서버 시각, 동의 시 null (1.15.0+) |`,
  })
  @ApiSuccessResponse({ type: UpdateMarketingConsentResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async updateMarketingConsent(
    @CurrentUser() user: CurrentUserPayload,
    @Body({ schema: UpdateMarketingConsentDto }) dto: UpdateMarketingConsentDto,
  ): Promise<UpdateMarketingConsentResponseDto> {
    return this.#updateMarketingConsentUseCase.execute({ userId: user.userId, agreed: dto.agreed });
  }

  @Patch("consent/marketing-push")
  @HttpCode(HttpStatus.OK)
  @ApiDoc({
    summary: "광고성 앱 푸시 수신 동의 변경",
    operationId: "updateMarketingPushConsent",
    description:
      "광고성 앱 푸시 수신 동의를 변경합니다. 야간 광고성 푸시는 별도로 발송하지 않습니다. 응답의 marketingPushAgreedAt(동의)·marketingPushWithdrawnAt(철회, 1.15.0+)은 처리한 서버 시각입니다.",
  })
  @ApiSuccessResponse({ type: UpdateMarketingPushConsentResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async updateMarketingPushConsent(
    @CurrentUser() user: CurrentUserPayload,
    @Body({ schema: UpdateMarketingPushConsentDto }) dto: UpdateMarketingPushConsentDto,
  ): Promise<UpdateMarketingPushConsentResponseDto> {
    return this.#updateMarketingPushConsentUseCase.execute({
      userId: user.userId,
      agreed: dto.agreed,
    });
  }

  @Patch("consent/ai-data-sharing")
  @HttpCode(HttpStatus.OK)
  @ApiDoc({
    summary: "AI 데이터 처리 동의 변경",
    operationId: "updateAiDataSharingConsent",
    description: `입력한 할 일·메모 텍스트와 리포트용 기록 통계를 Google Gemini로 보내 처리하는 데 동의하거나 거부·철회합니다.

**요청 Body**
| 필드 | 타입 | 설명 |
|------|------|------|
| \`agreed\` | boolean | true=동의, false=거부·철회 |
| \`version\` | string | 앱이 보여 준 안내 버전. 현재 버전만 받습니다 |

거부·철회하면 AI 할 일 정리·메모 정리·반복 제안·리포트 AI 요약을 쓰지 않으며, 그 밖의 기능은 그대로 쓸 수 있습니다.
1.13.0 이상 앱은 동의하지 않은 상태에서 AI 기능을 요청하면 \`AI_1311\`을 받습니다.`,
  })
  @ApiSuccessResponse({ type: UpdateAiDataSharingConsentResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.SYS_0002 })
  async updateAiDataSharingConsent(
    @CurrentUser() user: CurrentUserPayload,
    @Body({ schema: UpdateAiDataSharingConsentDto }) dto: UpdateAiDataSharingConsentDto,
  ): Promise<UpdateAiDataSharingConsentResponseDto> {
    return this.#updateAiDataSharingConsentUseCase.execute({
      userId: user.userId,
      agreed: dto.agreed,
      version: dto.version,
    });
  }
}
