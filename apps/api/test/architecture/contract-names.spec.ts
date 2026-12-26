import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { uniq } from "es-toolkit";
import ts from "typescript";
import { z } from "zod";

const sourceRoot = resolve(import.meta.dirname, "../../src");
const SNAPSHOT_PATH = resolve(
  import.meta.dirname,
  "../e2e/platform/__snapshots__/openapi-contract.e2e-spec.ts.snap",
);

const KEBAB_PATH = /^\/v\d+(?:\/(?:[a-z]+(?:-[a-z]+)*|\{[a-zA-Z]+\}))+$/;
const CAMEL_NAME = /^[a-z]+(?:[A-Z][a-z0-9]*)*$/;
const UPPER_SNAKE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
const LOWER_SNAKE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const DATE_VERSION = /^\d{4}-\d{2}-\d{2}$/;
const READ_OPERATION_ID = /^(?:get|search)[A-Z]/;
const WRITE_OPERATION_ID = /^(?!(?:get|handle|process|on)[A-Z])[a-z]+[A-Z]/;
const QUEUE_NAME = /^[a-z]+(?:-[a-z]+)*\.[a-z]+(?:-[a-z]+)*\.v\d+$/;
const PAGE_PARAMETERS = new Set(["cursor", "limit", "size"]);

/** 값이 그림의 key인 칸. key는 소문자와 밑줄이다. id를 값 목록으로 갖는 자원은 고양이 배지(프로필 그림의 key)뿐이다 */
const PICTURE_KEY_FIELDS = new Set(["profileImage", "icon", "id"]);

/** 앱이 모르는 새 값을 읽는 자리. 그림 key의 목록에서도 대문자다 */
const UNKNOWN_VALUE = "UNKNOWN";

// 아래 RELEASED_* 목록은 이미 출시돼 바꾸지 못하는 이름이다. 새 이름은 더하지 않고 규칙에 맞게 짓는다

const RELEASED_LIMIT_ROUTES = [
  "GET /v1/ai/reports",
  "GET /v1/blocks",
  "GET /v1/cheers/received",
  "GET /v1/cheers/sent",
  "GET /v1/follows/friends",
  "GET /v1/follows/requests/received",
  "GET /v1/follows/requests/sent",
  "GET /v1/follows/search",
  "GET /v1/invites/me/invitees",
  "GET /v1/notifications",
  "GET /v1/notifications/inbox",
  "GET /v1/nudges/interactions",
  "GET /v1/nudges/received",
  "GET /v1/nudges/sent",
  "GET /v1/nudges/todos/{todoId}/thanks",
];

const RELEASED_LIST_SHAPE_ROUTES = RELEASED_LIMIT_ROUTES.filter(
  (route) => route !== "GET /v1/nudges/interactions",
);

const RELEASED_QUERY_NAMES = ["redirect_uri", "code_challenge", "user_hint", "search"];

const RELEASED_OPERATION_IDS = [
  "healthCheck",
  "handleAiSuggestion",
  "googleOAuthStart",
  "googleOAuthCallback",
  "kakaoOAuthStart",
  "kakaoOAuthCallback",
  "login",
  "logout",
  "naverOAuthStart",
  "naverOAuthCallback",
  "register",
];

/** 할 일의 카테고리를 바꾸는 일과 카테고리를 고치는 일이 같은 operationId로 출시됐다 */
const RELEASED_DUPLICATE_OPERATION_IDS = ["updateTodoCategory"];

const RELEASED_LOWERCASE_VALUES = [
  "ios|android",
  "login|link",
  "received|sent",
  "move|delete",
  "move|delete|none",
  "day|month",
  "rain|heat",
  "before|after",
  "accept|dismiss",
  "rain|storm|snow",
  "todoWet",
  "todoHot",
  "wetLater",
  "dawn|morning|afternoon|evening",
  "wetTomorrow",
  "clear",
  "tomorrow",
  "calm",
];

const RELEASED_QUEUE_NAMES = [
  "account-purge.v1",
  "admin-notification.v1",
  "ai-report-generation.v1",
  "ai-suggestion-analysis.v1",
  "email-delivery.v1",
  "invite-maintenance.v1",
  "invite-reward.v1",
  "notification-dead-letter.v1",
  "notification.v1",
  "outbound-usage-retention.v1",
  "premium-grant-sweep.v1",
  "push-delivery-dead-letter.v1",
  "push-delivery.v1",
  "quota-abandoned-refund.v1",
  "retention.v1",
  "schedule-watchdog.v1",
  "store-subscription-reconcile.v1",
  "timezone-reminder.v1",
  "todo-reminder.v1",
  "todo-series-materialization.v1",
  "todo-timezone-rebase.v1",
  "voice-plan-application-cleanup.v1",
];

interface Operation {
  readonly route: string;
  readonly method: string;
  readonly path: string;
  readonly operationId: string | null;
  readonly queryNames: readonly string[];
  readonly responseSchemaName: string | null;
}

interface ValueList {
  readonly field: string | null;
  readonly values: readonly string[];
}

const schemaReferenceSchema = z.object({
  content: z.object({
    "application/json": z.object({
      schema: z.object({
        properties: z.object({ data: z.object({ $ref: z.string() }) }),
      }),
    }),
  }),
});

const documentPathsSchema = z.record(
  z.string(),
  z.record(
    z.string(),
    z.object({
      operationId: z.string().optional(),
      parameters: z
        .array(z.object({ in: z.string(), name: z.string(), schema: z.unknown() }))
        .default([]),
      responses: z.record(z.string(), z.unknown()),
    }),
  ),
);

const documentComponentsSchema = z.object({
  schemas: z.record(
    z.string(),
    z.object({ properties: z.record(z.string(), z.unknown()).optional() }),
  ),
});

// Vitest snapshot은 JSON과 셋이 다르다. backtick을 escape하고, 끝 쉼표를 남기고, 문자열 속 줄바꿈과 따옴표를 그대로 쓴다
function readSnapshot(name: string): unknown {
  const file = readFileSync(SNAPSHOT_PATH, "utf8");
  const start = file.indexOf("`\n", file.indexOf(`> ${name} 1\`] = `)) + 2;
  const json = file
    .slice(start, file.indexOf("\n`;", start))
    .replace(/\\(`|\\|\$\{)/g, "$1")
    .replace(
      /^( *)("[^"\n]*": )?(?!"[^"\n]*": )"([\s\S]*?)"(,?)$/gm,
      (_line, indent: string, key: string | undefined, text: string, comma: string) =>
        `${indent}${key ?? ""}${JSON.stringify(text)}${comma}`,
    )
    .replace(/,(\n *[}\]])/g, "$1");
  return JSON.parse(json);
}

function findResponseSchemaName(responses: Record<string, unknown>): string | null {
  const reference = schemaReferenceSchema.safeParse(responses["200"] ?? responses["201"]).data;
  return (
    reference?.content["application/json"].schema.properties.data.$ref.split("/").at(-1) ?? null
  );
}

function readOperations(paths: unknown): Operation[] {
  return Object.entries(documentPathsSchema.parse(paths)).flatMap(([path, operations]) =>
    Object.entries(operations).map(([method, { operationId, parameters, responses }]) => ({
      route: `${method.toUpperCase()} ${path}`,
      method,
      path,
      operationId: operationId ?? null,
      queryNames: parameters
        .filter((parameter) => parameter.in === "query")
        .map((parameter) => parameter.name),
      responseSchemaName: findResponseSchemaName(responses),
    })),
  );
}

function readValueLists(node: unknown, field: string | null = null): ValueList[] {
  if (Array.isArray(node)) {
    return node.flatMap((item) => readValueLists(item, field));
  }
  if (node === null || typeof node !== "object") {
    return [];
  }
  const parameterName = z.object({ in: z.string(), name: z.string() }).safeParse(node).data?.name;
  return Object.entries(node).flatMap(([key, child]) => {
    if (key === "enum" || key === "const") {
      const values = [child].flat().filter((value) => typeof value === "string");
      return [{ field, values }];
    }
    if (key === "properties") {
      return Object.entries(z.record(z.string(), z.unknown()).parse(child)).flatMap(
        ([property, schema]) => readValueLists(schema, property),
      );
    }
    return readValueLists(child, parameterName ?? field);
  });
}

function isRuledValueList({ field, values }: ValueList): boolean {
  const pattern = field != null && PICTURE_KEY_FIELDS.has(field) ? LOWER_SNAKE : UPPER_SNAKE;
  return values.every(
    (value) => pattern.test(value) || DATE_VERSION.test(value) || value === UNKNOWN_VALUE,
  );
}

function readSourceFiles(directory: string): ts.SourceFile[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return readSourceFiles(path);
    }
    if (!entry.name.endsWith(".ts") || entry.name.endsWith(".spec.ts")) {
      return [];
    }
    const text = readFileSync(path, "utf8");
    return text.includes("defineQueue(")
      ? [ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)]
      : [];
  });
}

function findConstantText(source: ts.SourceFile, name: string): string | null {
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) {
      continue;
    }
    for (const { name: constant, initializer } of statement.declarationList.declarations) {
      if (constant.getText(source) === name && initializer != null) {
        return ts.isStringLiteral(initializer) ? initializer.text : null;
      }
    }
  }
  return null;
}

function findNameExpression(source: ts.SourceFile, definition: ts.Expression) {
  if (!ts.isObjectLiteralExpression(definition)) {
    return null;
  }
  for (const property of definition.properties) {
    if (ts.isPropertyAssignment(property) && property.name.getText(source) === "name") {
      return property.initializer;
    }
  }
  return null;
}

// 다른 큐의 정의를 펼치거나 `<큐>.name`을 쓰는 정의는 같은 큐의 worker·스케줄이라 이름을 새로 짓지 않는다
function readQueueNames(source: ts.SourceFile): string[] {
  const names: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.expression.getText(source) === "defineQueue") {
      const [definition] = node.arguments;
      const name = definition == null ? null : findNameExpression(source, definition);
      if (name != null && !ts.isPropertyAccessExpression(name)) {
        names.push(
          ts.isStringLiteral(name)
            ? name.text
            : (findConstantText(source, name.getText(source)) ?? name.getText(source)),
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names;
}

describe("계약 이름", () => {
  const paths = readSnapshot("openapi-paths");
  const components = readSnapshot("openapi-components");
  const operations = readOperations(paths);
  const { schemas } = documentComponentsSchema.parse(components);

  it("주소는 소문자 kebab-case다", () => {
    // When
    const violations = operations.filter(({ path }) => !KEBAB_PATH.test(path));

    // Then
    // 버전이 없는 주소는 배포와 감시가 부르는 상태 확인 하나다
    expect(violations.map(({ route }) => route)).toEqual(["GET /health"]);
  });

  it("쪽 크기를 limit으로 받는 조회는 출시된 것뿐이다", () => {
    // When
    const routes = operations.filter(({ queryNames }) => queryNames.includes("limit"));

    // Then
    expect(routes.map(({ route }) => route)).toEqual(RELEASED_LIMIT_ROUTES);
  });

  it("쪽을 넘기는 조회는 items와 pagination으로 응답한다", () => {
    // When
    const violations = operations.filter(({ method, queryNames, responseSchemaName }) => {
      if (method !== "get" || !queryNames.some((name) => PAGE_PARAMETERS.has(name))) {
        return false;
      }
      const properties = schemas[responseSchemaName ?? ""]?.properties ?? {};
      return !("items" in properties && "pagination" in properties);
    });

    // Then
    expect(violations.map(({ route }) => route)).toEqual(RELEASED_LIST_SHAPE_ROUTES);
  });

  it("쿼리 이름은 camelCase이고 순서는 sort, 검색어는 q로 받는다", () => {
    // When
    const violations = operations
      .flatMap(({ queryNames }) => queryNames)
      .filter(
        (name) =>
          !CAMEL_NAME.test(name) ||
          (/^(?:sort|order)/.test(name) && name !== "sort") ||
          ["search", "query", "keyword"].includes(name),
      );

    // Then
    expect(uniq(violations)).toEqual(RELEASED_QUERY_NAMES);
  });

  it("값 목록은 대문자와 밑줄이고 그림 key만 소문자와 밑줄이다", () => {
    // When
    const violations = [...readValueLists(paths), ...readValueLists(components)].filter(
      (list) => !isRuledValueList(list),
    );

    // Then
    expect(uniq(violations.map(({ values }) => values.join("|")))).toEqual(
      RELEASED_LOWERCASE_VALUES,
    );
  });

  it("operationId는 조회면 get·search, 그 밖이면 하는 일의 동사로 시작한다", () => {
    // When
    const violations = operations.filter(
      ({ method, operationId }) =>
        !(method === "get" ? READ_OPERATION_ID : WRITE_OPERATION_ID).test(operationId ?? ""),
    );

    // Then
    expect(violations.map(({ operationId }) => operationId)).toEqual(RELEASED_OPERATION_IDS);
  });

  it("operationId는 서로 겹치지 않는다", () => {
    // Given
    const operationIds = operations.map(({ operationId }) => operationId);

    // When
    const duplicates = operationIds.filter((id, index) => operationIds.indexOf(id) !== index);

    // Then
    expect(duplicates).toEqual(RELEASED_DUPLICATE_OPERATION_IDS);
  });

  it("큐 이름은 <context>.<목적>.v<n>이다", () => {
    // When
    const names = readSourceFiles(sourceRoot).flatMap(readQueueNames);
    const violations = names.filter((name) => !QUEUE_NAME.test(name));

    // Then
    expect(violations.toSorted()).toEqual(RELEASED_QUEUE_NAMES);
  });
});
