import { ErrorCode } from "@aido/api/errors";
import { DEFAULT_LOCALE, type SupportedLocale } from "@aido/api/vocabulary";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";

import {
  CurrentUser,
  type CurrentUserPayload,
} from "#api/modules/identity/sessions/identity-sessions-http.public";
import { API_VERSION } from "#api/platform/http/api-versioning";
import { Locale } from "#api/platform/http/decorators/locale.decorator";
import { SWAGGER_TAGS } from "#api/platform/http/swagger/constants/swagger.constant";
import { ApiErrorResponse } from "#api/platform/http/swagger/decorators/api-error.decorator";
import { ApiDoc } from "#api/platform/http/swagger/decorators/api-operation.decorator";
import { ApiSuccessResponse } from "#api/platform/http/swagger/decorators/api-response.decorator";

import { GetWeeklyAchievementUseCase } from "../../../application/use-cases/get-weekly-achievement.use-case.js";
import { ListWeeklyAchievementYearsUseCase } from "../../../application/use-cases/list-weekly-achievement-years.use-case.js";
import { ListWeeklyAchievementsUseCase } from "../../../application/use-cases/list-weekly-achievements.use-case.js";
import {
  toWeeklyAchievementListResponse,
  toWeeklyAchievementResponse,
  toWeeklyAchievementYearsResponse,
} from "./weekly-achievement-response.mapper.js";
import {
  GetWeeklyAchievementsQueryDto,
  WeeklyAchievementDetailResponseDto,
  WeeklyAchievementListResponseDto,
  WeeklyAchievementParamDto,
  WeeklyAchievementYearsResponseDto,
} from "./weekly-achievement.dto.js";

@ApiTags(SWAGGER_TAGS.WEEKLY_ACHIEVEMENTS)
@ApiBearerAuth()
@Controller({ path: "weekly-achievements", version: API_VERSION.V1 })
export class WeeklyAchievementController {
  readonly #listWeeklyAchievements: ListWeeklyAchievementsUseCase;
  readonly #listWeeklyAchievementYears: ListWeeklyAchievementYearsUseCase;
  readonly #getWeeklyAchievement: GetWeeklyAchievementUseCase;

  constructor(
    listWeeklyAchievements: ListWeeklyAchievementsUseCase,
    listWeeklyAchievementYears: ListWeeklyAchievementYearsUseCase,
    getWeeklyAchievement: GetWeeklyAchievementUseCase,
  ) {
    this.#listWeeklyAchievements = listWeeklyAchievements;
    this.#listWeeklyAchievementYears = listWeeklyAchievementYears;
    this.#getWeeklyAchievement = getWeeklyAchievement;
  }

  @Get()
  @ApiHeader({
    name: "Accept-Language",
    description: '응답 텍스트 언어 ("ko" | "en", 미전송 시 ko)',
    required: false,
    example: "ko",
  })
  @ApiDoc({
    summary: "주간 달성 현황 목록 조회",
    operationId: "getWeeklyAchievements",
    description: `
## 주간 달성 현황 목록

연도별 주간 할 일 달성 현황을 커서 기반 페이지네이션으로 조회합니다.

### 인증 필요
\`Authorization: Bearer {accessToken}\`

### 요청 예시
\`\`\`
GET /weekly-achievements?year=2026&size=20
GET /weekly-achievements?year=2026&cursor=21&size=20
\`\`\`

### 응답 필드
| 필드 | 타입 | 설명 |
|------|------|------|
| \`items[].weekLabel\` | string | 주차 라벨 (예: 3월 2주차, 올해가 아닌 주는 2025년 12월 1주차) |
| \`items[].dateRange\` | object | 해당 주의 월~일 날짜 범위 |
| \`items[].completionRate\` | number | 완료율 (0-100%) |
| \`summary.currentStreak\` | number | 그해 가장 최근 기록까지의 연속 달성 주 (앞 해에서 이어 온 주 포함) |
| \`summary.bestStreak\` | number | 그해 안에서 끝난 연속 중 최고 기록 (앞 해에서 이어 온 주 포함) |
| \`summary.averageRate\` | number | 평균 완료율 |
		`,
  })
  @ApiSuccessResponse({ type: WeeklyAchievementListResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async getWeeklyAchievements(
    @CurrentUser() user: CurrentUserPayload,
    @Query({ schema: GetWeeklyAchievementsQueryDto }) query: GetWeeklyAchievementsQueryDto,
    @Locale() requestedLocale: SupportedLocale | null,
  ): Promise<WeeklyAchievementListResponseDto> {
    const achievements = await this.#listWeeklyAchievements.execute({
      userId: user.userId,
      year: query.year,
      cursor: query.cursor,
      size: query.size,
    });
    return toWeeklyAchievementListResponse(achievements, requestedLocale ?? DEFAULT_LOCALE);
  }

  @Get("years")
  @ApiDoc({
    summary: "주간 달성 기록이 있는 연도 목록 조회",
    operationId: "getWeeklyAchievementYears",
    description: `
## 주간 달성 기록이 있는 연도

기록이 하나라도 있는 ISO 연도를 최근 해부터 돌려줍니다. 해가 바뀐 뒤에도 지난해 기록을 고를 수 있게 합니다.

### 인증 필요
\`Authorization: Bearer {accessToken}\`

### 요청 예시
\`\`\`
GET /weekly-achievements/years
\`\`\`
		`,
  })
  @ApiSuccessResponse({ type: WeeklyAchievementYearsResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  async getWeeklyAchievementYears(
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<WeeklyAchievementYearsResponseDto> {
    const years = await this.#listWeeklyAchievementYears.execute({ userId: user.userId });
    return toWeeklyAchievementYearsResponse(years);
  }

  @Get(":year/:week")
  @ApiHeader({
    name: "Accept-Language",
    description: '응답 텍스트 언어 ("ko" | "en", 미전송 시 ko)',
    required: false,
    example: "ko",
  })
  @ApiDoc({
    summary: "주간 달성 현황 상세 조회",
    operationId: "getWeeklyAchievement",
    description: `
## 주간 달성 현황 상세

특정 연도/주차의 할 일 달성 현황을 조회합니다.

### 인증 필요
\`Authorization: Bearer {accessToken}\`

### 요청 예시
\`\`\`
GET /weekly-achievements/2026/10
\`\`\`
		`,
  })
  @ApiSuccessResponse({ type: WeeklyAchievementDetailResponseDto })
  @ApiErrorResponse({ errorCode: ErrorCode.AUTH_0101 })
  @ApiErrorResponse({ errorCode: ErrorCode.ACHIEVEMENT_1801 })
  async getWeeklyAchievement(
    @CurrentUser() user: CurrentUserPayload,
    @Param({ schema: WeeklyAchievementParamDto }) params: WeeklyAchievementParamDto,
    @Locale() requestedLocale: SupportedLocale | null,
  ): Promise<WeeklyAchievementDetailResponseDto> {
    const { achievement, localToday } = await this.#getWeeklyAchievement.execute({
      userId: user.userId,
      year: params.year,
      week: params.week,
    });
    return toWeeklyAchievementResponse(achievement, requestedLocale ?? DEFAULT_LOCALE, localToday);
  }
}
