import { ErrorCode } from "@aido/api/errors";
import type { SupportedLocale } from "@aido/api/vocabulary";
import { Body, Controller, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { Public } from "#api/modules/identity/sessions/presentation/http/decorators/public.decorator";
import {
  CurrentRequestSource,
  type RequestSource,
} from "#api/modules/identity/sessions/presentation/http/decorators/request-source.decorator";
import { RegisterUseCase } from "#api/modules/identity/users/application/use-cases/register.use-case";
import { toRegisterResponse } from "#api/modules/identity/users/presentation/http/v1/user-account-response.mapper";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { ResponseLocale } from "#api/platform/http/decorators/locale.decorator";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiErrorResponse } from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiCreatedSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";
import { RateLimit } from "#api/platform/throttle/rate-limits";

import { MessageResponseDto } from "../../../../sessions/presentation/http/v1/login.dto.js";
import { toRequestMetadata } from "../../../../sessions/presentation/http/v1/request-metadata.mapper.js";
import { UserRateLimits } from "../users.rate-limits.js";
import { RegisterDto, type RegisterResponseDto } from "./user-account.dto.js";

@ApiTags(SWAGGER_TAGS.USER_AUTH)
@Controller({ path: "auth", version: API_VERSION.V1 })
export class RegistrationController {
  readonly #registerUseCase: RegisterUseCase;

  constructor(registerUseCase: RegisterUseCase) {
    this.#registerUseCase = registerUseCase;
  }

  @Post("register")
  @Public()
  @RateLimit(UserRateLimits.register)
  @ApiDoc({
    summary: "회원가입",
    operationId: "register",
    description: `
이메일과 비밀번호로 계정을 만들고 인증 메일을 예약합니다.
\`passwordConfirm\`은 \`password\`와 같아야 합니다. \`name\`은 선택값입니다.
\`termsAgreed\`와 \`privacyAgreed\`는 필수입니다. \`marketingAgreed\`와 \`marketingPushAgreed\`를 생략하면 각각 false입니다.

성공 시 \`message\`, \`email\`, \`emailSent\`를 반환합니다.
\`emailSent\`가 true이면 \`POST /v1/auth/verify-email\`로 코드를 확인합니다.
false이면 가입은 완료됐으므로 인증 메일 재발송을 요청하세요.

### ⚠️ 에러 케이스
| 코드 | 상황 |
|------|------|
| EMAIL_0501 | 이미 가입된 이메일 |

### ⏱️ 제한사항
- IP당 분당 5회까지 호출할 수 있고, 넘으면 429(SYS_0001)입니다
		`,
  })
  @ApiCreatedSuccessResponse({ type: MessageResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.EMAIL_0501 })
  async register(
    @Body({ schema: RegisterDto }) dto: RegisterDto,
    @CurrentRequestSource() source: RequestSource,
    @ResponseLocale() emailLocale: SupportedLocale,
  ): Promise<RegisterResponseDto> {
    const result = await this.#registerUseCase.execute({
      email: dto.email,
      password: dto.password,
      name: dto.name,
      termsAgreed: dto.termsAgreed,
      privacyAgreed: dto.privacyAgreed,
      marketingAgreed: dto.marketingAgreed,
      marketingPushAgreed: dto.marketingPushAgreed,
      metadata: toRequestMetadata(source),
      emailLocale,
    });
    return toRegisterResponse(result);
  }
}
