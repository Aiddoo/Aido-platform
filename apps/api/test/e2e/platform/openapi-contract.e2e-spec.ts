import { createHash } from "node:crypto";

import { ErrorCode, Errors } from "@aido/api/errors";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { mapValues, pickBy } from "es-toolkit";
import { z } from "zod";

import { convertStandardSchema } from "#api/platform/http/swagger/standard-schema.converter";
import { RELEASED_V1_OPENAPI_CONTRACT } from "#test/e2e/fixtures/released-v1-openapi-contract";
import { RELEASED_V1_8_2_OPENAPI_CONTRACT } from "#test/e2e/fixtures/released-v1.8.2-openapi-contract";
import { RELEASED_V1_19_0_OPENAPI_CONTRACT } from "#test/e2e/fixtures/released-v1.19.0-openapi-contract";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";

const RELEASED_OPENAPI_CONTRACTS = [
  RELEASED_V1_OPENAPI_CONTRACT,
  RELEASED_V1_8_2_OPENAPI_CONTRACT,
] as const;

const DOCUMENTATION_ONLY_FIELDS = new Set([
  "deprecated",
  "description",
  "example",
  "examples",
  "summary",
  "tags",
  "title",
]);

function stableContract(value: unknown, parentKey?: string): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stableContract(item));
  }
  if (value === null || typeof value !== "object") {
    return value;
  }

  const children = new Map<string, unknown>(Object.entries(value));
  const isJsonSchemaPropertiesMap = parentKey === "properties";
  return Object.fromEntries(
    [...children.keys()]
      .filter((key) => isJsonSchemaPropertiesMap || !DOCUMENTATION_ONLY_FIELDS.has(key))
      .sort()
      .map((key) => [key, stableContract(children.get(key), key)]),
  );
}

// 1.8.2까지의 할 일 파서는 두 선택 필드를 버린다. required와 기존 속성은 원본 지문으로 비교한다.
function omitTodoFieldsUnknownToOldApps(value: unknown, parentKey?: string): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => omitTodoFieldsUnknownToOldApps(item));
  }
  if (value === null || typeof value !== "object") {
    return value;
  }

  const children = new Map<string, unknown>(Object.entries(value));
  if (
    parentKey === "properties" &&
    children.has("scheduledTime") &&
    (children.has("isAllDay") || children.has("visibility"))
  ) {
    if (children.has("visibility")) {
      children.delete("priority");
    }
    children.delete("reminderMinutes");
  }
  return Object.fromEntries(
    [...children].map(([key, child]) => [key, omitTodoFieldsUnknownToOldApps(child, key)]),
  );
}

function contractFingerprint(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(stableContract(value)))
    .digest("hex");
}

const errorResponseCodeSchema = z.object({
  content: z.object({
    "application/json": z.object({
      schema: z.object({
        properties: z.object({
          error: z.object({
            properties: z.object({
              code: z.object({ enum: z.array(z.string()).optional(), example: z.string() }),
            }),
          }),
        }),
      }),
    }),
  }),
});

/** 응답에 선언된 오류 코드 목록. 단일 코드 응답은 example 하나, 여러 코드 응답은 enum 전체다. */
function declaredErrorCodes(response: unknown): string[] {
  const { schema } = errorResponseCodeSchema.parse(response).content["application/json"];
  const code = schema.properties.error.properties.code;
  return code.enum ?? [code.example];
}

function selectReleasedContract(
  source: Record<string, unknown>,
  releasedNames: readonly string[],
): Record<string, unknown> {
  return Object.fromEntries(
    releasedNames.filter((name) => name in source).map((name) => [name, source[name]]),
  );
}

describe("OpenAPI 계약 (e2e)", () => {
  let testContext: E2eTestContext;

  beforeAll(async () => {
    testContext = await createE2eApp();
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  beforeEach(async () => {
    await testContext.reset();
  });

  it("JSON Schema의 title·description 사용자 필드 변경을 fingerprint에 반영한다", () => {
    // Given
    // OpenAPI 문서 메타데이터와 이름이 같은 실제 JSON Schema 필드
    const releasedSchema = {
      type: "object",
      properties: {
        title: { type: "string", maxLength: 200 },
        description: { type: "string", nullable: true },
      },
      required: ["title", "description"],
    };
    const breakingSchema = {
      type: "object",
      properties: {
        title: { type: "number" },
        description: { type: "boolean" },
      },
      required: ["title", "description"],
    };

    // When
    const releasedFingerprint = contractFingerprint(releasedSchema);
    const breakingFingerprint = contractFingerprint(breakingSchema);

    // Then
    // 필드 shape 변경을 문서 문구 변경으로 오인해 누락하면 안 된다
    expect(breakingFingerprint).not.toBe(releasedFingerprint);
  });

  it("OpenAPI 문서가 스냅샷과 일치한다 (클라이언트 계약 무변경)", () => {
    // Given
    // main.ts와 동일한 기본 문서 설정 (paths/schemas는 컨트롤러에서 파생)
    const config = new DocumentBuilder().setTitle("Aido API").setVersion("1.0.0").build();

    // When
    const document = SwaggerModule.createDocument(testContext.app, config, {
      standardSchemaConverter: convertStandardSchema,
    });

    // Then
    // 의도한 계약 변경일 때만 `pnpm --filter @aido/server test:contract --update`로 갱신하고 diff를 계약 변경으로 리뷰한다
    expect(document.paths).toMatchSnapshot("openapi-paths");
    expect(document.components).toMatchSnapshot("openapi-components");
  });

  it("친구 초대 API는 operationId·인증·오류 상태를 문서에 선언한다", () => {
    // Given
    const config = new DocumentBuilder().setTitle("Aido API").setVersion("1.0.0").build();
    const document = SwaggerModule.createDocument(testContext.app, config, {
      standardSchemaConverter: convertStandardSchema,
    });

    // When
    const operations = {
      availability: document.paths["/v1/invites/availability"]?.get,
      myInvite: document.paths["/v1/invites/me"]?.get,
      rotate: document.paths["/v1/invites/me/rotate"]?.post,
      invitees: document.paths["/v1/invites/me/invitees"]?.get,
      preview: document.paths["/v1/invites/{code}"]?.get,
      redeem: document.paths["/v1/invites/{code}/redeem"]?.post,
    };

    // Then
    expect(Object.values(operations).map((operation) => operation?.operationId)).toEqual([
      "getInviteAvailability",
      "getMyInvite",
      "rotateInviteCode",
      "getInvitedFriends",
      "getInvitePreview",
      "redeemInvite",
    ]);
    expect(operations.preview?.security).toBeUndefined();
    expect(operations.myInvite?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(operations.preview?.responses ?? {})).toEqual(
      expect.arrayContaining(["200", "403", "404", "410", "429"]),
    );
    expect(Object.keys(operations.preview?.responses ?? {})).not.toContain("401");
    expect(Object.keys(operations.rotate?.responses ?? {})).toEqual(
      expect.arrayContaining(["200", "401", "403", "429"]),
    );
    expect(Object.keys(operations.redeem?.responses ?? {})).toEqual(
      expect.arrayContaining(["200", "400", "401", "403", "404", "409", "410", "429"]),
    );
  });

  it("같은 상태 코드로 나가는 오류 코드를 모두 문서에 선언한다", () => {
    // Given
    const config = new DocumentBuilder().setTitle("Aido API").setVersion("1.0.0").build();
    const document = SwaggerModule.createDocument(testContext.app, config, {
      standardSchemaConverter: convertStandardSchema,
    });
    const redeemResponses = document.paths["/v1/invites/{code}/redeem"]?.post?.responses ?? {};
    const parseTodoResponses = document.paths["/v1/ai/parse-todo"]?.post?.responses ?? {};
    const parseMemoResponses = document.paths["/v1/ai/parse-memo"]?.post?.responses ?? {};
    const linkResponses = document.paths["/v1/auth/link"]?.post?.responses ?? {};
    const deleteCategoryResponses =
      document.paths["/v1/todo-categories/{id}"]?.delete?.responses ?? {};

    // When
    const declared = {
      redeem: {
        400: declaredErrorCodes(redeemResponses["400"]),
        403: declaredErrorCodes(redeemResponses["403"]),
        404: declaredErrorCodes(redeemResponses["404"]),
        409: declaredErrorCodes(redeemResponses["409"]),
        410: declaredErrorCodes(redeemResponses["410"]),
      },
      parseTodo: { 429: declaredErrorCodes(parseTodoResponses["429"]) },
      parseMemo: { 429: declaredErrorCodes(parseMemoResponses["429"]) },
      linkSocialAccount: { 409: declaredErrorCodes(linkResponses["409"]) },
      deleteTodoCategory: { 400: declaredErrorCodes(deleteCategoryResponses["400"]) },
    };

    // Then
    // 한 상태에 하나만 남기던 데코레이터 중첩으로 코드가 빠지면 안 된다
    expect(declared).toEqual({
      redeem: {
        400: [ErrorCode.INVITE_2103, ErrorCode.SYS_0002],
        403: [ErrorCode.BLOCK_2204, ErrorCode.INVITE_2105, ErrorCode.INVITE_2106],
        404: [ErrorCode.INVITE_2101, ErrorCode.USER_0601],
        409: [ErrorCode.INVITE_2104],
        410: [ErrorCode.INVITE_2102],
      },
      parseTodo: { 429: [ErrorCode.AI_1303, ErrorCode.AI_1310] },
      parseMemo: { 429: [ErrorCode.AI_1303, ErrorCode.AI_1310] },
      linkSocialAccount: {
        409: [
          ErrorCode.APPLE_0355,
          ErrorCode.GOOGLE_0405,
          ErrorCode.KAKAO_0306,
          ErrorCode.NAVER_0455,
        ],
      },
      deleteTodoCategory: {
        400: [ErrorCode.SYS_0002, ErrorCode.TODO_CATEGORY_0854, ErrorCode.TODO_CATEGORY_0855],
      },
    });
  });

  it("요청 path·query·body를 검증하는 모든 엔드포인트는 400에 검증 실패 SYS_0002를 선언한다", () => {
    // Given
    const config = new DocumentBuilder().setTitle("Aido API").setVersion("1.0.0").build();
    const document = SwaggerModule.createDocument(testContext.app, config, {
      standardSchemaConverter: convertStandardSchema,
    });
    const operationSchema = z.object({
      parameters: z.array(z.object({ in: z.string() })).optional(),
      requestBody: z.unknown().optional(),
      responses: z.record(z.string(), z.unknown()),
    });

    // When
    const missing = Object.entries(document.paths).flatMap(([route, pathItem]) =>
      Object.entries(pathItem).flatMap(([method, operation]) => {
        const parsed = operationSchema.safeParse(operation);
        if (!parsed.success) {
          return [];
        }
        const { parameters = [], requestBody, responses } = parsed.data;
        const hasInput =
          requestBody != null ||
          parameters.some((parameter) => parameter.in === "path" || parameter.in === "query");
        const operationName = `${method.toUpperCase()} ${route}`;
        if (!hasInput) {
          return [];
        }
        const badRequest = errorResponseCodeSchema.safeParse(responses["400"]);
        const codes = badRequest.success
          ? (badRequest.data.content["application/json"].schema.properties.error.properties.code
              .enum ?? [
              badRequest.data.content["application/json"].schema.properties.error.properties.code
                .example,
            ])
          : [];
        return codes.includes(ErrorCode.SYS_0002) ? [] : [operationName];
      }),
    );

    // Then
    expect(missing).toEqual([]);
  });

  it("오류 코드를 실제로 나가는 HTTP 상태에만 선언한다", () => {
    // Given
    const config = new DocumentBuilder().setTitle("Aido API").setVersion("1.0.0").build();
    const document = SwaggerModule.createDocument(testContext.app, config, {
      standardSchemaConverter: convertStandardSchema,
    });
    const httpStatusByCode = new Map<string, number>(
      Object.entries(Errors).map(([code, error]) => [code, error.httpStatus]),
    );
    // 요청 한도 초과는 전역 필터가 429에 SYS_0001을 담는다
    const isThrottled = (status: string, code: string) =>
      status === "429" && code === ErrorCode.SYS_0001;

    // When
    const mismatches = Object.entries(document.paths).flatMap(([route, pathItem]) =>
      Object.entries(pathItem).flatMap(([method, operation]) =>
        Object.entries(
          z.object({ responses: z.record(z.string(), z.unknown()) }).safeParse(operation).data
            ?.responses ?? {},
        ).flatMap(([status, response]) =>
          errorResponseCodeSchema.safeParse(response).success
            ? declaredErrorCodes(response)
                .filter(
                  (code) =>
                    httpStatusByCode.get(code) !== Number(status) && !isThrottled(status, code),
                )
                .map(
                  (code) =>
                    `${method.toUpperCase()} ${route} ${code}: ${status} → ${httpStatusByCode.get(code)}`,
                )
            : [],
        ),
      ),
    );

    // Then
    expect(mismatches).toEqual([]);
  });

  it("오류 응답 schema는 content 안에만 둔다 (공통 응답이 선언한 응답을 덮지 않는다)", () => {
    // Given
    const config = new DocumentBuilder().setTitle("Aido API").setVersion("1.0.0").build();
    const document = SwaggerModule.createDocument(testContext.app, config, {
      standardSchemaConverter: convertStandardSchema,
    });

    // When
    const strayResponses = Object.entries(document.paths).flatMap(([route, pathItem]) =>
      Object.entries(pathItem).flatMap(([method, operation]) =>
        Object.entries(
          z.object({ responses: z.record(z.string(), z.unknown()) }).safeParse(operation).data
            ?.responses ?? {},
        )
          .filter(([, response]) => z.object({ schema: z.unknown() }).safeParse(response).success)
          .map(([status]) => `${method.toUpperCase()} ${route} ${status}`),
      ),
    );

    // Then
    expect(strayResponses).toEqual([]);
  });

  it.each(RELEASED_OPENAPI_CONTRACTS)(
    "스토어 배포된 $releasedClientVersion 클라이언트의 요청·응답·상태 코드 계약을 보존한다",
    (releasedContract) => {
      // Given
      // 운영과 같은 /v1 prefix가 적용된 현재 OpenAPI 계약
      const config = new DocumentBuilder().setTitle("Aido API").setVersion("1.0.0").build();
      const document = SwaggerModule.createDocument(testContext.app, config, {
        standardSchemaConverter: convertStandardSchema,
      });
      const currentSchemas: Record<string, unknown> = document.components?.schemas ?? {};
      const currentPaths = Object.fromEntries(
        Object.entries(document.paths).map(([route, contract]) => [
          route === "/health" ? route : route.replace(/^\/v1/, ""),
          contract,
        ]),
      );

      // When
      // 배포 클라이언트가 알고 있는 surface만 선택 (새 API 추가는 허용)
      const missingSchemas = releasedContract.schemaNames.filter(
        (name) => !(name in currentSchemas),
      );
      const missingPaths = releasedContract.pathNames.filter((route) => !(route in currentPaths));
      const releasedSchemas = selectReleasedContract(currentSchemas, releasedContract.schemaNames);
      const releasedPaths = selectReleasedContract(currentPaths, releasedContract.pathNames);

      // Then
      // 문구 변경은 무시하되 Zod shape/request/response/status 구조는 동일
      expect({
        releasedClientVersion: releasedContract.releasedClientVersion,
        sourceCommit: releasedContract.sourceCommit,
        missingSchemas,
        missingPaths,
        schemasFingerprint: contractFingerprint(omitTodoFieldsUnknownToOldApps(releasedSchemas)),
        pathsFingerprint: contractFingerprint(omitTodoFieldsUnknownToOldApps(releasedPaths)),
      }).toEqual({
        releasedClientVersion: releasedContract.releasedClientVersion,
        sourceCommit: releasedContract.sourceCommit,
        missingSchemas: [],
        missingPaths: [],
        schemasFingerprint: releasedContract.schemasFingerprint,
        pathsFingerprint: releasedContract.pathsFingerprint,
      });
    },
  );

  it("스토어 배포된 1.19.0 클라이언트의 계약을 schema와 operation마다 보존한다", () => {
    // Given
    const config = new DocumentBuilder().setTitle("Aido API").setVersion("1.0.0").build();
    const document = SwaggerModule.createDocument(testContext.app, config, {
      standardSchemaConverter: convertStandardSchema,
    });
    const { schemaFingerprints, operationFingerprints } = RELEASED_V1_19_0_OPENAPI_CONTRACT;
    const currentSchemas: Record<string, unknown> = document.components?.schemas ?? {};
    const currentOperations: Record<string, unknown> = Object.fromEntries(
      Object.entries(document.paths).flatMap(([route, pathItem]) =>
        Object.entries(pathItem).map(([method, operation]) => [
          `${method.toUpperCase()} ${route}`,
          operation,
        ]),
      ),
    );

    // When
    // 1.19.0이 아는 이름만 고른다. 새로 더한 schema와 operation은 막지 않는다
    const currentFingerprints = {
      schemaFingerprints: mapValues(
        pickBy(currentSchemas, (_schema, name) => name in schemaFingerprints),
        contractFingerprint,
      ),
      operationFingerprints: mapValues(
        pickBy(currentOperations, (_operation, route) => route in operationFingerprints),
        contractFingerprint,
      ),
    };

    // Then
    expect(currentFingerprints).toEqual({ schemaFingerprints, operationFingerprints });
  });
});
