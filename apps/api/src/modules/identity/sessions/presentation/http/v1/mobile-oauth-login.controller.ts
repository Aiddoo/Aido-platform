import { ErrorCode } from "@aido/api/errors";
import { Header, Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { LoginWithMobileOAuthTokenUseCase } from "#api/modules/identity/sessions/application/use-cases/login-with-mobile-oauth-token.use-case";
import { Public } from "#api/modules/identity/sessions/presentation/http/decorators/public.decorator";
import {
  CurrentRequestSource,
  type RequestSource,
} from "#api/modules/identity/sessions/presentation/http/decorators/request-source.decorator";
import { toSocialAuthTokensResponse } from "#api/modules/identity/sessions/presentation/http/v1/login-response.mapper";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { AppVersion } from "#api/platform/http/request-client/request-client.decorator";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiErrorResponse } from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiAppVersionHeader } from "#api/platform/http/swagger/decorators/api-header.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";
import { RateLimit } from "#api/platform/throttle/rate-limits";

import { SessionRateLimits } from "../sessions.rate-limits.js";
import {
  AppleMobileCallbackDto,
  AuthTokensDto,
  type LoginResponseDto,
  GoogleMobileCallbackDto,
  KakaoMobileCallbackDto,
  NaverMobileCallbackDto,
} from "./login.dto.js";
import { toRequestMetadata } from "./request-metadata.mapper.js";

const MOBILE_LOGIN_RESULT = `성공 응답에는 userTag와 accountRestored가 포함됩니다. 새로 가입한 계정이면 isNewUser가 true입니다.
유효하지 않은 토큰은 401(SOCIAL_0202)입니다. IP당 분당 ${SessionRateLimits.mobileOAuthLogin.limitPerMinute}회를 초과하면 429(SYS_0001)입니다.`;

@ApiTags(SWAGGER_TAGS.USER_AUTH)
@Controller({ path: "auth", version: API_VERSION.V1 })
export class MobileOAuthLoginController {
  readonly #loginWithMobileOAuthTokenUseCase: LoginWithMobileOAuthTokenUseCase;

  constructor(loginWithMobileOAuthTokenUseCase: LoginWithMobileOAuthTokenUseCase) {
    this.#loginWithMobileOAuthTokenUseCase = loginWithMobileOAuthTokenUseCase;
  }

  @Post("apple/callback")
  @HttpCode(HttpStatus.OK)
  @Public()
  @RateLimit(SessionRateLimits.mobileOAuthLogin)
  @Header("Vary", "Origin, X-App-Version")
  @ApiAppVersionHeader()
  @ApiDoc({
    summary: "Apple 로그인 (모바일 네이티브)",
    operationId: "appleCallback",
    description: `Apple 로그인 결과의 idToken을 보냅니다. Apple이 처음 제공한 이름은 userName으로 보냅니다. nonce를 사용했다면 원본 값을 함께 보냅니다.

${MOBILE_LOGIN_RESULT}`,
  })
  @ApiSuccessResponse({ type: AuthTokensDto })
  @ApiErrorResponse({ errorCode: ErrorCode.SOCIAL_0202 })
  async appleCallback(
    @Body({ schema: AppleMobileCallbackDto }) dto: AppleMobileCallbackDto,
    @CurrentRequestSource() source: RequestSource,
    @AppVersion() appVersion?: string,
  ): Promise<LoginResponseDto> {
    const result = await this.#loginWithMobileOAuthTokenUseCase.execute({
      provider: "APPLE",
      token: dto.idToken,
      userName: dto.userName,
      metadata: toRequestMetadata(source, dto),
      nonce: dto.nonce,
    });

    return toSocialAuthTokensResponse(result, appVersion);
  }

  @Post("google/callback")
  @HttpCode(HttpStatus.OK)
  @Public()
  @RateLimit(SessionRateLimits.mobileOAuthLogin)
  @Header("Vary", "Origin, X-App-Version")
  @ApiAppVersionHeader()
  @ApiDoc({
    summary: "Google 로그인 (모바일 네이티브)",
    operationId: "googleMobileCallback",
    description: `Google 로그인 결과의 idToken을 보냅니다. 이름을 처음 전달할 때만 userName을 보낼 수 있습니다.

${MOBILE_LOGIN_RESULT}`,
  })
  @ApiSuccessResponse({ type: AuthTokensDto })
  @ApiErrorResponse({ errorCode: ErrorCode.SOCIAL_0202 })
  async googleCallback(
    @Body({ schema: GoogleMobileCallbackDto }) dto: GoogleMobileCallbackDto,
    @CurrentRequestSource() source: RequestSource,
    @AppVersion() appVersion?: string,
  ): Promise<LoginResponseDto> {
    const result = await this.#loginWithMobileOAuthTokenUseCase.execute({
      provider: "GOOGLE",
      token: dto.idToken,
      userName: dto.userName,
      metadata: toRequestMetadata(source, dto),
    });

    return toSocialAuthTokensResponse(result, appVersion);
  }

  @Post("kakao/callback")
  @HttpCode(HttpStatus.OK)
  @Public()
  @RateLimit(SessionRateLimits.mobileOAuthLogin)
  @Header("Vary", "Origin, X-App-Version")
  @ApiAppVersionHeader()
  @ApiDoc({
    summary: "Kakao 로그인 (모바일 네이티브)",
    operationId: "kakaoMobileCallback",
    description: `Kakao 로그인 결과의 accessToken을 보냅니다. 서버가 토큰으로 카카오 계정 정보를 조회합니다. 클라이언트가 프로필을 직접 보내지 않습니다.

${MOBILE_LOGIN_RESULT}`,
  })
  @ApiSuccessResponse({ type: AuthTokensDto })
  @ApiErrorResponse({ errorCode: ErrorCode.SOCIAL_0202 })
  async kakaoCallback(
    @Body({ schema: KakaoMobileCallbackDto }) dto: KakaoMobileCallbackDto,
    @CurrentRequestSource() source: RequestSource,
    @AppVersion() appVersion?: string,
  ): Promise<LoginResponseDto> {
    const result = await this.#loginWithMobileOAuthTokenUseCase.execute({
      provider: "KAKAO",
      token: dto.accessToken,
      userName: dto.userName,
      metadata: toRequestMetadata(source, dto),
    });

    return toSocialAuthTokensResponse(result, appVersion);
  }

  @Post("naver/callback")
  @HttpCode(HttpStatus.OK)
  @Public()
  @RateLimit(SessionRateLimits.mobileOAuthLogin)
  @Header("Vary", "Origin, X-App-Version")
  @ApiAppVersionHeader()
  @ApiDoc({
    summary: "Naver 로그인 (모바일 네이티브)",
    operationId: "naverMobileCallback",
    description: `Naver 로그인 결과의 accessToken을 보냅니다. 서버가 토큰으로 네이버 계정 정보를 조회합니다. 클라이언트가 프로필을 직접 보내지 않습니다.

${MOBILE_LOGIN_RESULT}`,
  })
  @ApiSuccessResponse({ type: AuthTokensDto })
  @ApiErrorResponse({ errorCode: ErrorCode.SOCIAL_0202 })
  async naverCallback(
    @Body({ schema: NaverMobileCallbackDto }) dto: NaverMobileCallbackDto,
    @CurrentRequestSource() source: RequestSource,
    @AppVersion() appVersion?: string,
  ): Promise<LoginResponseDto> {
    const result = await this.#loginWithMobileOAuthTokenUseCase.execute({
      provider: "NAVER",
      token: dto.accessToken,
      userName: dto.userName,
      metadata: toRequestMetadata(source, dto),
    });

    return toSocialAuthTokensResponse(result, appVersion);
  }
}
