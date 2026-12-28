import { ErrorCode, Errors } from "@aido/api/errors";
import type { INestApplication, Type } from "@nestjs/common";
import { ModulesContainer } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { difference } from "es-toolkit";

import { AppConfigAppReleasesAdminModule } from "#api/modules/app-config/app-releases/app-config-app-releases.public";
// identity-users.public이 이 Module을 열면 사용자 providers가 social·operations public을 거쳐 그 public으로 돌아와 파일 순환이다
import { IdentityUsersAdminModule } from "#api/modules/identity/users/identity-users-admin.module";
import { OperationsBroadcastCampaignsModule } from "#api/modules/operations/broadcast-campaigns/operations-broadcast-campaigns.public";
import { SocialUserReportsAdminModule } from "#api/modules/social/user-reports/social-user-reports.public";
import { appConfig, type AppSettings } from "#api/platform/config/app.config";
import {
  SWAGGER_TAG_DESCRIPTIONS,
  SWAGGER_TAGS,
  type SwaggerTag,
} from "#api/platform/http/swagger/constants/swagger.constant";

import { convertStandardSchema } from "./platform/http/swagger/standard-schema.converter.js";

const APP_DOCS_PATH = "api/docs";
const ADMIN_DOCS_PATH = "api/admin/docs";

const ADMIN_DOC_ERROR_CODES = [
  ErrorCode.ADMIN_1401,
  ErrorCode.ADMIN_1402,
  ErrorCode.ADMIN_1403,
  ErrorCode.ADMIN_1404,
  ErrorCode.ADMIN_1405,
  ErrorCode.ADMIN_1406,
  ErrorCode.REPORT_2255,
] as const;

function adminErrorCodeTable(): string {
  const rows = ADMIN_DOC_ERROR_CODES.map(
    (code) => `| ${code} | ${Errors[code].httpStatus} | ${Errors[code].message} |`,
  );
  return ["| 코드 | HTTP | 설명 |", "|------|------|------|", ...rows].join("\n");
}

const APP_DOCS_DESCRIPTION = `AI TodoList 앱을 위한 백엔드 API

## 공통 응답 형식

일반 응답은 성공 여부와 시각을 포함합니다. 기능 공지 설정 등 원문을 보내는 경로는 각 API의 응답 예시를 따릅니다.

### ✅ 성공 응답
\`\`\`json
{
  "success": true,
  "data": { ... },
  "timestamp": 1705309200000
}
\`\`\`

### ❌ 에러 응답
\`\`\`json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "에러 메시지"
  },
  "timestamp": 1705309200000
}
\`\`\`

## 인증
- **Bearer Token 방식** (JWT)
- 헤더: \`Authorization: Bearer {token}\`
- 토큰 갱신: \`POST /v1/auth/refresh\`

## API 버저닝
- 경로에 버전을 둡니다(\`/v1\`, \`/v2\`). Deprecated 표시된 작업은 설명에 적힌 앱 버전까지만 지원합니다.
- 상태 확인은 \`GET /health\`를 사용합니다.
`;

function adminDocsDescription(): string {
  return `관리자 전용 API

## 인증
- **Bearer Token 방식** (JWT)
- **ADMIN 역할 필수**: role이 ADMIN인 사용자만 접근 가능
- 헤더: \`Authorization: Bearer {token}\`

## 에러 코드
${adminErrorCodeTable()}
`;
}

const ADMIN_MODULES: Type[] = [
  AppConfigAppReleasesAdminModule,
  IdentityUsersAdminModule,
  OperationsBroadcastCampaignsModule,
  SocialUserReportsAdminModule,
];

const ADMIN_TAGS: SwaggerTag[] = [
  SWAGGER_TAGS.ADMIN_NOTIFICATIONS,
  SWAGGER_TAGS.ADMIN_USERS,
  SWAGGER_TAGS.ADMIN_REPORTS,
  SWAGGER_TAGS.ADMIN_GROWTH,
  SWAGGER_TAGS.ADMIN_SYSTEM,
];

function documentConfig(title: string, description: string, tags: readonly SwaggerTag[]) {
  const builder = new DocumentBuilder()
    .setTitle(title)
    .setVersion("local")
    .setDescription(description)
    .addServer("http://localhost:8080", "Local Development")
    .addServer("https://api-staging.aido.kr", "Staging")
    .addServer("https://api.aido.kr", "Production")
    .addBearerAuth({ type: "http", scheme: "bearer", bearerFormat: "JWT" });

  for (const tag of tags) {
    builder.addTag(tag, SWAGGER_TAG_DESCRIPTIONS[tag]);
  }
  return builder.build();
}

export function createApiDocuments(app: INestApplication) {
  const modules = [...app.get(ModulesContainer).values()]
    .filter((module) => module.controllers.size > 0)
    .map((module) => module.metatype);
  const appTags = difference(Object.values(SWAGGER_TAGS), ADMIN_TAGS);
  return {
    app: SwaggerModule.createDocument(
      app,
      documentConfig("Aido API", APP_DOCS_DESCRIPTION, appTags),
      {
        include: difference(modules, ADMIN_MODULES),
        standardSchemaConverter: convertStandardSchema,
      },
    ),
    admin: SwaggerModule.createDocument(
      app,
      documentConfig("Aido Admin API", adminDocsDescription(), ADMIN_TAGS),
      { include: ADMIN_MODULES, standardSchemaConverter: convertStandardSchema },
    ),
  };
}

const SWAGGER_UI_OPTIONS = {
  docExpansion: "list",
  filter: true,
  tryItOutEnabled: true,
  operationsSorter: "method",
  tagsSorter: "alpha",
  defaultModelsExpandDepth: 1,
  defaultModelExpandDepth: 2,
  displayOperationId: true,
  displayRequestDuration: true,
  syntaxHighlight: { activate: true, theme: "monokai" },
};

export function setupApiDocs(app: INestApplication): string | undefined {
  if (!app.get<AppSettings>(appConfig.KEY).devTools.swaggerUi) {
    return undefined;
  }

  const documents = createApiDocuments(app);
  SwaggerModule.setup(APP_DOCS_PATH, app, documents.app, {
    customSiteTitle: "Aido API Documentation",
    swaggerOptions: {
      ...SWAGGER_UI_OPTIONS,
      requestSnippetsEnabled: true,
      requestSnippets: {
        generators: {
          curl_bash: { title: "cURL (bash)", syntax: "bash" },
          curl_cmd: { title: "cURL (cmd)", syntax: "cmd" },
        },
        defaultExpanded: true,
      },
    },
  });
  SwaggerModule.setup(ADMIN_DOCS_PATH, app, documents.admin, {
    customSiteTitle: "Aido Admin API Documentation",
    // 신고 접수 이메일의 처리 링크는 #/{tag}/{operationId}를 쓴다.
    swaggerOptions: { ...SWAGGER_UI_OPTIONS, deepLinking: true },
  });
  return `/${APP_DOCS_PATH}`;
}
