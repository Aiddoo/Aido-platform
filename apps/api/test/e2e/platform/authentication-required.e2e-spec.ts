import { ErrorCode } from "@aido/api/errors";
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
import request from "supertest";

import { convertStandardSchema } from "#api/platform/http/swagger/standard-schema.converter";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

// 로그인 없이 열 주소를 더할 때만 이 목록을 고친다. 문서의 자물쇠 표시와 다를 수 있어 실제 응답으로 비교한다
const PUBLIC_ROUTES = [
  "get /health",
  "get /v1/app-config/app-version",
  "get /v1/app-config/feature-discovery",
  "get /v1/auth/google/start",
  "get /v1/auth/google/web-callback",
  "get /v1/auth/kakao/start",
  "get /v1/auth/kakao/web-callback",
  "get /v1/auth/naver/start",
  "get /v1/auth/naver/web-callback",
  "get /v1/invites/availability",
  "get /v1/invites/{code}",
  "post /v1/auth/apple/callback",
  "post /v1/auth/exchange",
  "post /v1/auth/forgot-password",
  "post /v1/auth/google/callback",
  "post /v1/auth/kakao/callback",
  "post /v1/auth/login",
  "post /v1/auth/naver/callback",
  "post /v1/auth/refresh",
  "post /v1/auth/register",
  "post /v1/auth/resend-verification",
  "post /v1/auth/reset-password",
  "post /v1/auth/verify-email",
  "post /v1/notifications/marketing-push/opt-out",
  "post /v1/notifications/push-devices/unregister",
];

function listRoutes(paths: OpenAPIObject["paths"]) {
  return Object.entries(paths).flatMap(([path, item]) =>
    METHODS.filter((method) => item[method] != null).map((method) => ({
      route: `${method} ${path}`,
      method,
      url: path.replace(/\{[^}]+\}/g, "1"),
    })),
  );
}

describe("모든 주소의 로그인 확인 (e2e)", () => {
  let testContext: E2eTestContext;

  beforeAll(async () => {
    testContext = await createE2eApp();
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  it("목록에 적은 주소만 로그인 없이 열리고 나머지는 모두 401 AUTH_0101이다", async () => {
    // Given
    const document = SwaggerModule.createDocument(testContext.app, new DocumentBuilder().build(), {
      standardSchemaConverter: convertStandardSchema,
    });
    const openRoutes: string[] = [];

    // When
    for (const { route, method, url } of listRoutes(document.paths)) {
      const response = await request(testContext.app.getHttpServer())[method](url);
      if (response.status !== 401 || response.body.error?.code !== ErrorCode.AUTH_0101) {
        openRoutes.push(route);
      }
    }

    // Then
    expect(openRoutes.toSorted()).toEqual(PUBLIC_ROUTES);
  });
});
