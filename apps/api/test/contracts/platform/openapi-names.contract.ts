import type { OpenAPIObject, ResponsesObject } from "@nestjs/swagger";
import { groupBy, isPlainObject, uniq } from "es-toolkit";

import { listApiOperations } from "#test/setup/list-api-operations";

const KEBAB_PATH = /^\/v\d+(?:\/(?:[a-z]+(?:-[a-z]+)*|\{[a-zA-Z]+\}))+$/;
const CAMEL_NAME = /^[a-z]+(?:[A-Z][a-z0-9]*)*$/;
const UPPER_SNAKE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
const LOWER_SNAKE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const DATE_VERSION = /^\d{4}-\d{2}-\d{2}$/;
const READ_OPERATION_ID = /^(?:get|search)[A-Z]/;
const WRITE_OPERATION_ID = /^(?!(?:get|handle|process|on)[A-Z])[a-z]+[A-Z]/;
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

interface ValueList {
  readonly field: string | null;
  readonly values: readonly string[];
}

function findResponseSchemaName(responses: ResponsesObject): string | null {
  const response = responses["200"] ?? responses["201"];
  if (response == null || !("content" in response)) {
    return null;
  }
  const schema = response.content?.["application/json"]?.schema;
  const data = schema && "properties" in schema ? schema.properties?.data : undefined;
  return data && "$ref" in data ? (data.$ref.split("/").at(-1) ?? null) : null;
}

function readOperations(paths: OpenAPIObject["paths"]) {
  return listApiOperations(paths).map(({ method, route, path, operation }) => ({
    method,
    route,
    path,
    operationId: operation.operationId ?? null,
    queryNames: (operation.parameters ?? []).flatMap((parameter) =>
      "in" in parameter && parameter.in === "query" ? [parameter.name] : [],
    ),
    responseSchemaName: findResponseSchemaName(operation.responses),
  }));
}

function readValueLists(node: unknown, field: string | null = null): ValueList[] {
  if (Array.isArray(node)) {
    return node.flatMap((item) => readValueLists(item, field));
  }
  if (!isPlainObject(node)) {
    return [];
  }
  const parameterName = "in" in node && typeof node.name === "string" ? node.name : field;
  return Object.entries(node).flatMap(([key, child]) => {
    if (key === "enum" || key === "const") {
      const values = [child].flat().filter((value) => typeof value === "string");
      return [{ field, values }];
    }
    if (key === "properties" && isPlainObject(child)) {
      return Object.entries(child).flatMap(([property, schema]) =>
        readValueLists(schema, property),
      );
    }
    return readValueLists(child, parameterName);
  });
}

function isRuledValueList({ field, values }: ValueList): boolean {
  const pattern = field != null && PICTURE_KEY_FIELDS.has(field) ? LOWER_SNAKE : UPPER_SNAKE;
  return values.every(
    (value) => pattern.test(value) || DATE_VERSION.test(value) || value === UNKNOWN_VALUE,
  );
}

export function describeOpenApiNames(
  readDocument: () => Pick<OpenAPIObject, "paths" | "components">,
): void {
  describe("계약 이름", () => {
    let operations: ReturnType<typeof readOperations>;

    beforeAll(() => {
      operations = readOperations(readDocument().paths);
    });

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
      expect(routes.map(({ route }) => route).toSorted()).toEqual(RELEASED_LIMIT_ROUTES.toSorted());
    });

    it("쪽을 넘기는 조회는 items와 pagination으로 응답한다", () => {
      // When
      const violations = operations.filter(({ method, queryNames, responseSchemaName }) => {
        if (method !== "get" || !queryNames.some((name) => PAGE_PARAMETERS.has(name))) {
          return false;
        }
        const schema = readDocument().components?.schemas?.[responseSchemaName ?? ""];
        const properties = schema && "properties" in schema ? (schema.properties ?? {}) : {};
        return !("items" in properties && "pagination" in properties);
      });

      // Then
      expect(violations.map(({ route }) => route).toSorted()).toEqual(
        RELEASED_LIST_SHAPE_ROUTES.toSorted(),
      );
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
      expect(uniq(violations).toSorted()).toEqual(RELEASED_QUERY_NAMES.toSorted());
    });

    it("값 목록은 대문자와 밑줄이고 그림 key만 소문자와 밑줄이다", () => {
      // When
      const { paths, components } = readDocument();
      const violations = [...readValueLists(paths), ...readValueLists(components)].filter(
        (list) => !isRuledValueList(list),
      );

      // Then
      expect(uniq(violations.map(({ values }) => values.join("|"))).toSorted()).toEqual(
        RELEASED_LOWERCASE_VALUES.toSorted(),
      );
    });

    it("operationId는 조회면 get·search, 그 밖이면 하는 일의 동사로 시작한다", () => {
      // When
      const violations = operations.filter(
        ({ method, operationId }) =>
          !(method === "get" ? READ_OPERATION_ID : WRITE_OPERATION_ID).test(operationId ?? ""),
      );

      // Then
      expect(violations.map(({ operationId }) => operationId).toSorted()).toEqual(
        RELEASED_OPERATION_IDS.toSorted(),
      );
    });

    it("같은 operationId는 출시된 카테고리 수정과 할 일 분류 변경에만 허용한다", () => {
      // When
      const groups = groupBy(operations, (operation) => operation.operationId ?? "");
      const repeated = Object.entries(groups)
        .filter(([, entries]) => entries.length > 1)
        .map(([operationId, entries]) => ({
          operationId,
          routes: entries.map(({ route }) => route).toSorted(),
        }));

      // Then
      expect(repeated).toEqual([
        {
          operationId: "updateTodoCategory",
          routes: ["PATCH /v1/todo-categories/{id}", "PATCH /v1/todos/{id}/category"],
        },
      ]);
    });
  });
}
