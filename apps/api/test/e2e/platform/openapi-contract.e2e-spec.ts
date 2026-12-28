import { createHash } from "node:crypto";

import { ErrorCode, Errors } from "@aido/api/errors";
import type { OpenAPIObject } from "@nestjs/swagger";
import { createConfig, lintFromString } from "@redocly/openapi-core";
import { isEqual, mapValues, pickBy } from "es-toolkit";
import { z } from "zod";

import { createApiDocuments } from "#api/api-docs";
import { describeOpenApiNames } from "#test/contracts/platform/openapi-names.contract";
import { RELEASED_V1_OPENAPI_CONTRACT } from "#test/e2e/fixtures/released-v1-openapi-contract";
import { RELEASED_V1_8_2_OPENAPI_CONTRACT } from "#test/e2e/fixtures/released-v1.8.2-openapi-contract";
import { RELEASED_V1_19_0_OPENAPI_CONTRACT } from "#test/e2e/fixtures/released-v1.19.0-openapi-contract";
import { RELEASED_V2_0_0_OPENAPI_CONTRACT } from "#test/e2e/fixtures/released-v2.0.0-openapi-contract";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import { listApiOperations } from "#test/setup/list-api-operations";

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

// 출시 지문에는 JSON Schema 표기가 섞여 있어 같은 제약만 비교 직전에 당시 표기로 돌린다.
function releasedSchemaNotation(
  schema: Record<string, unknown>,
  key?: string,
): Record<string, unknown> {
  if (key === "schema" && isEqual(schema, { anyOf: [{ type: "boolean" }, { type: "string" }] })) {
    return { type: ["boolean", "string"] };
  }
  for (const choice of ["oneOf", "anyOf"] as const) {
    const variants = schema[choice];
    if (
      Array.isArray(variants) &&
      isEqual(variants.at(-1), { type: "string", nullable: true, enum: [null] })
    ) {
      const rest = variants.slice(0, -1);
      if (choice === "anyOf" && rest.length === 1 && rest[0]?.allOf) {
        const { anyOf: _alternatives, ...attributes } = schema;
        return { ...attributes, ...rest[0], nullable: true };
      }
      return { ...schema, [choice]: rest, nullable: true };
    }
  }
  if (schema.nullable !== true) {
    return schema;
  }
  if (typeof schema.minimum === "number" && schema.exclusiveMinimum === true) {
    const { minimum, ...rest } = schema;
    return { ...rest, exclusiveMinimum: minimum };
  }
  if (
    key === "metadata" &&
    isEqual(schema, { type: "object", nullable: true, additionalProperties: {} })
  ) {
    return { ...schema, propertyNames: { type: "string" } };
  }
  // 친구·카테고리 한도의 maxCount는 Nest class DTO라 출시 때부터 nullable 표기였다.
  const { type } = schema;
  if (
    key !== "maxCount" &&
    (type === "string" || type === "number") &&
    isEqual(schema, { type, nullable: true })
  ) {
    return { type: [type, "null"] };
  }
  return schema;
}

function stableContract(value: unknown, key?: string, parentKey?: string): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stableContract(item));
  }
  if (value === null || typeof value !== "object") {
    return value;
  }

  const fields: Record<string, unknown> = Object.fromEntries(
    Object.entries(value).filter(
      ([name]) => key === "properties" || !DOCUMENTATION_ONLY_FIELDS.has(name),
    ),
  );
  const children =
    parentKey === "properties" || key === "schema" ? releasedSchemaNotation(fields, key) : fields;
  return Object.fromEntries(
    Object.keys(children)
      .sort()
      .map((name) => [name, stableContract(children[name], name, key)]),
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

const ADMIN_NOTICE_REQUESTS = [
  { name: "BroadcastNotificationDto", route: "/v1/admin/notifications/broadcast" },
  { name: "TargetedNotificationDto", route: "/v1/admin/notifications/targeted" },
  { name: "CreateBroadcastCampaignDto", route: "/v2/admin/notifications/broadcasts" },
];

// 세 관리자 요청의 새 선택 필드만 뺀다. required 배열과 기존 필드의 제약은 출시 지문으로 검증한다.
function schemasForReleasedClients(
  document: Pick<OpenAPIObject, "components">,
): Record<string, unknown> {
  return mapValues(document.components?.schemas ?? {}, (schema, name) => {
    if (
      !ADMIN_NOTICE_REQUESTS.some((notice) => notice.name === name) ||
      !("properties" in schema) ||
      !schema.properties
    ) {
      return schema;
    }
    const { purpose: _purpose, ...properties } = schema.properties;
    return { ...schema, properties };
  });
}

// 새 purpose를 명시한 관리자 요청만 워커 전환 중 ADMIN_1406을 받는다.
function pathsForReleasedClients(paths: OpenAPIObject["paths"]) {
  return mapValues(paths, (path, route) => {
    if (!path?.post || !ADMIN_NOTICE_REQUESTS.some((notice) => notice.route === route)) {
      return path;
    }
    const { "503": unavailable, ...responses } = path.post.responses;
    if (!isEqual(declaredErrorCodes(unavailable), [ErrorCode.ADMIN_1406])) {
      return path;
    }
    return { ...path, post: { ...path.post, responses } };
  });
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
  const parsed = errorResponseCodeSchema.safeParse(response);
  if (!parsed.success) {
    return [];
  }
  const code = parsed.data.content["application/json"].schema.properties.error.properties.code;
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
  let documents: ReturnType<typeof createApiDocuments>;
  let document: Pick<OpenAPIObject, "paths" | "components">;
  let operations: ReturnType<typeof listApiOperations>;

  beforeAll(async () => {
    testContext = await createE2eApp();
    documents = createApiDocuments(testContext.app);
    // 출시 계약은 앱과 관리자 경로가 한 문서에 있던 때의 형태로 비교한다.
    document = {
      paths: { ...documents.app.paths, ...documents.admin.paths },
      components: {
        schemas: { ...documents.app.components?.schemas, ...documents.admin.components?.schemas },
      },
    };
    operations = listApiOperations(document.paths);
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  describeOpenApiNames(() => document);

  it("관리자 경로와 모델은 앱 문서에 나타나지 않는다", () => {
    // When
    const appPaths = Object.keys(documents.app.paths);
    const adminPaths = Object.keys(documents.admin.paths);

    // Then
    expect(appPaths.some((path) => path.includes("/admin/"))).toBe(false);
    expect(adminPaths).toContain("/v1/admin/notifications/targeted");
    expect(adminPaths.every((path) => path.includes("/admin/"))).toBe(true);
    expect(documents.app.components?.schemas).not.toHaveProperty("TargetedNotificationDto");
    expect(documents.admin.components?.schemas).toHaveProperty("TargetedNotificationDto");
  });

  it.each(["app", "admin"] as const)("%s 명세는 OpenAPI 3.0 구조와 참조를 지킨다", async (name) => {
    // Given
    const config = await createConfig({ extends: ["spec"] });
    // 출시 앱의 POST는 태그, DELETE는 ID를 받는다. 카테고리의 두 PATCH는 operationId를 공유한다.
    const expected =
      name === "app"
        ? [
            {
              ruleId: "no-identical-paths",
              path: "#/paths/~1v1~1follows~1{userId}",
              message: expect.stringContaining(
                "`/v1/follows/{userTag}` and `/v1/follows/{userId}`",
              ),
            },
            {
              ruleId: "operation-operationId-unique",
              path: "#/paths/~1v1~1todo-categories~1{id}/patch/updateTodoCategory",
            },
          ]
        : [];

    // When
    const problems = await lintFromString({ config, source: JSON.stringify(documents[name]) });

    // Then
    expect(
      problems.map(({ ruleId, message, location }) => ({
        ruleId,
        message,
        path: location[0]?.pointer,
      })),
    ).toMatchObject(expected);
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

  it("출시 지문은 같은 수치 경계의 표기만 허용하고 경계값과 포함 여부를 구분한다", () => {
    // Given
    const released = { type: "integer", nullable: true, exclusiveMinimum: 0 };
    const current = { type: "integer", nullable: true, minimum: 0, exclusiveMinimum: true };
    const fingerprint = (limit: unknown) => contractFingerprint({ properties: { limit } });

    // When
    const releasedFingerprint = fingerprint(released);

    // Then
    expect(fingerprint(current)).toBe(releasedFingerprint);
    expect(fingerprint({ ...current, minimum: 1 })).not.toBe(releasedFingerprint);
    expect(fingerprint({ ...current, exclusiveMinimum: false })).not.toBe(releasedFingerprint);
  });

  it("OpenAPI 문서가 스냅샷과 일치한다 (클라이언트 계약 무변경)", () => {
    // When
    const { paths, components } = document;

    // Then
    // 의도한 계약 변경일 때만 `pnpm --filter @aido/server test:contract --update`로 갱신하고 diff를 계약 변경으로 리뷰한다
    expect(paths).toMatchSnapshot("openapi-paths");
    expect(components).toMatchSnapshot("openapi-components");
  });

  it("친구 초대 API는 operationId·인증·오류 상태를 문서에 선언한다", () => {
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
    // When
    const missing = operations.flatMap(({ route, operation }) => {
      const hasInput =
        operation.requestBody != null ||
        operation.parameters?.some(
          (parameter) => "in" in parameter && (parameter.in === "path" || parameter.in === "query"),
        );
      if (!hasInput) {
        return [];
      }
      return declaredErrorCodes(operation.responses["400"]).includes(ErrorCode.SYS_0002)
        ? []
        : [route];
    });

    // Then
    expect(missing).toEqual([]);
  });

  it("오류 코드를 실제로 나가는 HTTP 상태에만 선언한다", () => {
    // Given
    const httpStatusByCode = new Map<string, number>(
      Object.entries(Errors).map(([code, error]) => [code, error.httpStatus]),
    );
    // 요청 한도 초과는 전역 필터가 429에 SYS_0001을 담는다
    const isThrottled = (status: string, code: string) =>
      status === "429" && code === ErrorCode.SYS_0001;

    // When
    const mismatches = operations.flatMap(({ route, operation }) =>
      Object.entries(operation.responses).flatMap(([status, response]) =>
        declaredErrorCodes(response)
          .filter(
            (code) => httpStatusByCode.get(code) !== Number(status) && !isThrottled(status, code),
          )
          .map((code) => `${route} ${code}: ${status} → ${httpStatusByCode.get(code)}`),
      ),
    );

    // Then
    expect(mismatches).toEqual([]);
  });

  it("오류 응답 schema는 content 안에만 둔다 (공통 응답이 선언한 응답을 덮지 않는다)", () => {
    // When
    const strayResponses = operations.flatMap(({ route, operation }) =>
      Object.entries(operation.responses)
        .filter(([, response]) => response != null && "schema" in response)
        .map(([status]) => `${route} ${status}`),
    );

    // Then
    expect(strayResponses).toEqual([]);
  });

  it.each(ADMIN_NOTICE_REQUESTS)(
    "$name의 목적은 선택이고 광고 발송을 잠시 받지 못하면 ADMIN_1406을 쓴다",
    ({ name, route }) => {
      // Given
      const schema = document.components?.schemas?.[name];

      // When
      const request = schema != null && "properties" in schema ? schema : undefined;

      // Then
      expect(request?.properties?.purpose).toMatchObject({
        type: "string",
        enum: ["TRANSACTIONAL", "ENGAGEMENT"],
        default: "TRANSACTIONAL",
      });
      expect(request?.required ?? []).not.toContain("purpose");
      expect(declaredErrorCodes(document.paths[route]?.post?.responses["503"])).toEqual([
        ErrorCode.ADMIN_1406,
      ]);
    },
  );

  it.each(RELEASED_OPENAPI_CONTRACTS)(
    "스토어 배포된 $releasedClientVersion 클라이언트의 요청·응답·상태 코드 계약을 보존한다",
    (releasedContract) => {
      // Given
      // 운영과 같은 /v1 prefix가 적용된 현재 OpenAPI 계약
      const currentSchemas = schemasForReleasedClients(document);
      const currentPaths = Object.fromEntries(
        Object.entries(pathsForReleasedClients(document.paths)).map(([route, contract]) => [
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

  it.each([RELEASED_V1_19_0_OPENAPI_CONTRACT, RELEASED_V2_0_0_OPENAPI_CONTRACT])(
    "$releasedClientVersion 앱에 필요한 스키마와 API 경로의 계약을 보존한다",
    ({ schemaFingerprints, operationFingerprints }) => {
      // Given
      const currentSchemas = schemasForReleasedClients(document);
      const currentOperations = Object.fromEntries(
        listApiOperations(pathsForReleasedClients(document.paths)).map(({ route, operation }) => [
          route,
          operation,
        ]),
      );

      // When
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
    },
  );
});
