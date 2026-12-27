import { zodSchema } from "ai";
import { isPlainObject, mapValues } from "es-toolkit";
import { z } from "zod";

import { exampleOutputs } from "#test/fixtures/ai-assistance/ai-prompt.fixture";

import { QUICK_PLAN_SYSTEM_EN } from "../../../action-plan-drafts/application/messages/locales/en/quick-plan-system.messages.js";
import { VOICE_NOTE_DIGEST_SYSTEM_EN } from "../../../action-plan-drafts/application/messages/locales/en/voice-note-digest-system.messages.js";
import { QUICK_PLAN_SYSTEM_KO } from "../../../action-plan-drafts/application/messages/locales/ko/quick-plan-system.messages.js";
import { VOICE_NOTE_DIGEST_SYSTEM_KO } from "../../../action-plan-drafts/application/messages/locales/ko/voice-note-digest-system.messages.js";
import { PARSE_MEMO_SYSTEM_EN } from "../../../parsed-drafts/application/messages/locales/en/parse-memo-system.messages.js";
import { PARSE_TODO_SYSTEM_EN } from "../../../parsed-drafts/application/messages/locales/en/parse-todo-system.messages.js";
import { PARSE_MEMO_SYSTEM_KO } from "../../../parsed-drafts/application/messages/locales/ko/parse-memo-system.messages.js";
import { PARSE_TODO_SYSTEM_KO } from "../../../parsed-drafts/application/messages/locales/ko/parse-todo-system.messages.js";
import { AI_TASK_OUTPUT_SCHEMAS } from "./ai-task-output.wire.js";
import { llmInteger, llmObject, nullableLlmEnum, nullableLlmObject } from "./llm-output.wire.js";
import { dateRefSchema, nullableTimeRefSchema } from "./schedule-expression.wire.js";

/** OpenAI strict·Gemini·Claude 공통으로 쓸 수 없는 JSON Schema 키워드 */
const FORBIDDEN_KEYWORDS = [
  "$ref",
  "$defs",
  "definitions",
  "oneOf",
  "allOf",
  "not",
  "const",
  "default",
  "pattern",
  "format",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
];

/** 스키마 전체를 돌며 규칙 위반을 경로와 함께 모은다. 칸 이름은 properties 안이라 키워드로 보지 않는다. */
function findViolations(node: unknown, path: string): string[] {
  if (Array.isArray(node)) {
    return node.flatMap((item, index) => findViolations(item, `${path}[${index}]`));
  }
  if (!isPlainObject(node)) {
    return [];
  }
  const violations = FORBIDDEN_KEYWORDS.filter((keyword) => keyword in node).map(
    (keyword) => `${path}: ${keyword}`,
  );
  const { properties, required, additionalProperties } = node;
  if (isPlainObject(properties)) {
    const keys = Object.keys(properties).sort();
    const requiredKeys = Array.isArray(required) ? [...required].sort() : [];
    if (JSON.stringify(keys) !== JSON.stringify(requiredKeys)) {
      violations.push(
        `${path}: required ${JSON.stringify(requiredKeys)} ≠ ${JSON.stringify(keys)}`,
      );
    }
    if (additionalProperties !== false) {
      violations.push(`${path}: additionalProperties`);
    }
  }
  const children = Object.entries(node).filter(([key]) => key !== "required" && key !== "enum");
  return [
    ...violations,
    ...children.flatMap(([key, value]) =>
      key === "properties" && isPlainObject(value)
        ? Object.entries(value).flatMap(([name, property]) =>
            findViolations(property, `${path}.${name}`),
          )
        : findViolations(value, `${path}/${key}`),
    ),
  ];
}

/** null이 아닌 갈래가 둘 이상인 anyOf의 경로. 도구 입력에서 유니온 배열은 문자열로 깨져 온다. */
function findUnions(node: unknown, path: string): string[] {
  if (Array.isArray(node)) {
    return node.flatMap((item, index) => findUnions(item, `${path}[${index}]`));
  }
  if (!isPlainObject(node)) {
    return [];
  }
  const { anyOf } = node;
  const branches = Array.isArray(anyOf) ? anyOf : [];
  const isUnion =
    branches.filter((branch) => !(isPlainObject(branch) && branch["type"] === "null")).length > 1;
  return [
    ...(isUnion ? [path] : []),
    ...Object.entries(node).flatMap(([key, value]) => findUnions(value, `${path}/${key}`)),
  ];
}

const TASK_OUTPUT_SCHEMAS: { id: string; schema: z.ZodType }[] = Object.entries(
  AI_TASK_OUTPUT_SCHEMAS,
).map(([id, schema]) => ({ id, schema }));

describe("업체 공통 구조화 출력 규칙", () => {
  it.each(TASK_OUTPUT_SCHEMAS)(
    "$id 출력 schema는 루트가 object이고 모든 칸이 required이며 금지 키워드가 없다",
    async ({ schema }: { schema: z.ZodType }) => {
      // When
      const jsonSchema = await zodSchema(schema).jsonSchema;
      // Then
      expect(jsonSchema.type).toBe("object");
      expect(findViolations(jsonSchema, "$")).toEqual([]);
    },
  );

  it.each(TASK_OUTPUT_SCHEMAS)(
    "$id 출력 schema의 anyOf는 값과 null 둘뿐이라 객체 유니온이 없다",
    async ({ schema }: { schema: z.ZodType }) => {
      // When
      const jsonSchema = await zodSchema(schema).jsonSchema;
      // Then
      expect(findUnions(jsonSchema, "$")).toEqual([]);
    },
  );

  it("규칙 검사는 preprocess 바깥의 nullable이 required에서 칸을 빼는 실수를 잡아낸다", async () => {
    // Given
    const inner = { hour: llmInteger().nullable() };
    const broken = llmObject({ time: llmObject(inner).nullable() });
    const correct = llmObject({ time: nullableLlmObject(inner) });
    // When
    const violations = [
      findViolations(await zodSchema(broken).jsonSchema, "$"),
      findViolations(await zodSchema(correct).jsonSchema, "$"),
    ];
    // Then
    expect(violations[0]).not.toEqual([]);
    expect(violations[1]).toEqual([]);
  });

  describe("배열·객체 칸을 JSON 문자열로 보낸 응답", () => {
    const planPrompts = [
      {
        id: "quick-plan",
        schema: AI_TASK_OUTPUT_SCHEMAS["quick-plan"],
        system: QUICK_PLAN_SYSTEM_KO,
      },
      {
        id: "voice-note-digest",
        schema: AI_TASK_OUTPUT_SCHEMAS["voice-note-digest"],
        system: VOICE_NOTE_DIGEST_SYSTEM_KO,
      },
      {
        id: "parse-memo",
        schema: AI_TASK_OUTPUT_SCHEMAS["parse-memo"],
        system: PARSE_MEMO_SYSTEM_KO,
      },
      {
        id: "parse-todo",
        schema: AI_TASK_OUTPUT_SCHEMAS["parse-todo"],
        system: PARSE_TODO_SYSTEM_KO,
      },
    ];

    /** 객체의 배열·객체 칸을 모두 JSON 문자열로 바꾼다. 실측한 `{"actions":"[...]"}`처럼 칸이 문자열로 온 모양이다. */
    function stringifyContainers(output: Record<string, unknown>) {
      return mapValues(output, (value) =>
        Array.isArray(value) || isPlainObject(value) ? JSON.stringify(value) : value,
      );
    }

    it.each(planPrompts)(
      "$id 예시의 모든 칸을 문자열로 보내도 같은 값으로 받는다",
      ({ schema, system }) => {
        // Given
        const outputs = exampleOutputs(system).filter(isPlainObject);
        // When
        const parsed = outputs.map((output) => schema.parse(stringifyContainers(output)));
        // Then
        expect(outputs.length).toBeGreaterThan(0);
        expect(parsed).toEqual(outputs.map((output) => schema.parse(output)));
      },
    );

    it("리포트의 tips와 제안의 picks도 문자열이면 풀어서 받는다", () => {
      // Given
      const report = {
        insightKey: null,
        insight: "잘했어요",
        tips: JSON.stringify(["일찍 시작하기"]),
      };
      const suggestion = { picks: JSON.stringify([]) };
      // When
      const parsed = [
        AI_TASK_OUTPUT_SCHEMAS.report.parse(report),
        AI_TASK_OUTPUT_SCHEMAS.suggestion.parse(suggestion),
      ];
      // Then
      expect(parsed).toEqual([
        { insightKey: null, insight: "잘했어요", tips: ["일찍 시작하기"] },
        { picks: [] },
      ]);
    });

    it("배열 안의 항목만 문자열이어도 풀어서 받는다", () => {
      // Given
      const item = { insightKey: null, insight: "잘했어요", tips: ["일찍 시작하기"] };
      const schema = llmObject({ reports: z.array(AI_TASK_OUTPUT_SCHEMAS.report) });
      // When
      const parsed = schema.parse({ reports: [JSON.stringify(item)] });
      // Then
      expect(parsed).toEqual({ reports: [item] });
    });

    it("JSON처럼 보이는 문자열 칸은 그대로 둔다", () => {
      // Given
      const schema = llmObject({ title: z.string(), note: z.string().nullable() });
      // When
      const parsed = schema.parse({ title: '["회의","준비"]', note: '{"a":1}' });
      // Then
      expect(parsed).toEqual({ title: '["회의","준비"]', note: '{"a":1}' });
    });

    it.each([
      { name: "JSON이 아닌 문자열", todos: "할 일 없음" },
      { name: "잘린 JSON", todos: '[{"title":"운동"' },
      { name: "끝에 괄호가 더 붙어 깨진 JSON", todos: '[{"title":"운동"}]}' },
      { name: "배열이 아닌 JSON 값", todos: "3" },
    ])("$name 값은 고쳐 받지 않고 schema가 거부한다", ({ todos }) => {
      // When
      const result = AI_TASK_OUTPUT_SCHEMAS["quick-plan"].safeParse({ todos, memo: null });
      // Then
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]).toMatchObject({ path: ["todos"], code: "invalid_type" });
    });

    it("문자열로 풀어 받는 처리는 업체에 보내는 JSON Schema를 바꾸지 않는다", async () => {
      // When
      const jsonSchema = await zodSchema(AI_TASK_OUTPUT_SCHEMAS["quick-plan"]).jsonSchema;
      // Then
      expect(jsonSchema).toMatchObject({
        type: "object",
        required: ["todos", "memo"],
        properties: { todos: { type: "array" } },
      });
    });
  });

  it("모델이 뺀 칸과 undefined인 칸은 null로 채우고 받은 값은 그대로 둔다", () => {
    // Given
    const draft = { kind: "WEEKDAY", weekday: "TUE", weekOffset: undefined };
    // When
    const parsed = dateRefSchema.parse(draft);
    // Then
    expect(parsed).toEqual({
      kind: "WEEKDAY",
      amount: null,
      weekday: "TUE",
      weekOffset: null,
      month: null,
      day: null,
      year: null,
    });
  });

  it("null도 되는 객체는 null을 그대로 받고 객체면 뺀 칸을 null로 채운다", () => {
    // When
    const results = [nullableTimeRefSchema.parse(null), nullableTimeRefSchema.parse({ hour: 3 })];
    // Then
    expect(results).toEqual([
      null,
      { hour: 3, minute: null, meridiem: null, partOfDay: null, relativeMinutes: null },
    ]);
  });

  it("모르는 말을 낸 nullable enum 칸만 null이 되고 업체에는 값 목록과 null만 알린다", async () => {
    // Given
    const schema = llmObject({ priority: nullableLlmEnum(z.enum(["HIGH", "LOW"])) });
    // When
    const values = ["HIGH", "URGENT", null].map((priority) => schema.parse({ priority }).priority);
    const jsonSchema = await zodSchema(schema).jsonSchema;
    // Then
    expect(values).toEqual(["HIGH", null, null]);
    expect(jsonSchema.properties).toEqual({
      priority: { anyOf: [{ type: "string", enum: ["HIGH", "LOW"] }, { type: "null" }] },
    });
  });

  it("null이 될 수 없는 칸을 빼면 출력 오류로 거절한다", () => {
    // When
    const result = dateRefSchema.safeParse({ amount: 1 });
    // Then
    expect(result.success).toBe(false);
  });

  it("llmInteger는 정수만 받고 JSON Schema에는 integer만 알린다", async () => {
    // Given
    const schema = llmObject({ day: llmInteger() });
    // When
    const results = [schema.safeParse({ day: 3 }).success, schema.safeParse({ day: 1.5 }).success];
    const jsonSchema = await zodSchema(schema).jsonSchema;
    // Then
    expect(results).toEqual([true, false]);
    expect(jsonSchema.properties).toEqual({ day: { type: "integer" } });
  });

  it.each([
    {
      name: "parse-todo ko",
      system: PARSE_TODO_SYSTEM_KO,
      schema: AI_TASK_OUTPUT_SCHEMAS["parse-todo"],
    },
    {
      name: "parse-todo en",
      system: PARSE_TODO_SYSTEM_EN,
      schema: AI_TASK_OUTPUT_SCHEMAS["parse-todo"],
    },
    {
      name: "parse-memo ko",
      system: PARSE_MEMO_SYSTEM_KO,
      schema: AI_TASK_OUTPUT_SCHEMAS["parse-memo"],
    },
    {
      name: "parse-memo en",
      system: PARSE_MEMO_SYSTEM_EN,
      schema: AI_TASK_OUTPUT_SCHEMAS["parse-memo"],
    },
    {
      name: "quick-plan ko",
      system: QUICK_PLAN_SYSTEM_KO,
      schema: AI_TASK_OUTPUT_SCHEMAS["quick-plan"],
    },
    {
      name: "quick-plan en",
      system: QUICK_PLAN_SYSTEM_EN,
      schema: AI_TASK_OUTPUT_SCHEMAS["quick-plan"],
    },
    {
      name: "voice-note-digest ko",
      system: VOICE_NOTE_DIGEST_SYSTEM_KO,
      schema: AI_TASK_OUTPUT_SCHEMAS["voice-note-digest"],
    },
    {
      name: "voice-note-digest en",
      system: VOICE_NOTE_DIGEST_SYSTEM_EN,
      schema: AI_TASK_OUTPUT_SCHEMAS["voice-note-digest"],
    },
  ] satisfies { name: string; system: string; schema: z.ZodType }[])(
    "$name 예시 출력은 값이 없는 칸까지 null로 모두 쓴다",
    ({ system, schema }) => {
      // When
      const outputs = exampleOutputs(system);
      // Then
      expect(outputs.length).toBeGreaterThan(0);
      for (const output of outputs) {
        expect(JSON.stringify(output)).toBe(JSON.stringify(schema.parse(output)));
      }
    },
  );

  it.each([
    { name: "parse-todo ko", system: PARSE_TODO_SYSTEM_KO },
    { name: "parse-todo en", system: PARSE_TODO_SYSTEM_EN },
    { name: "parse-memo ko", system: PARSE_MEMO_SYSTEM_KO },
    { name: "parse-memo en", system: PARSE_MEMO_SYSTEM_EN },
    { name: "quick-plan ko", system: QUICK_PLAN_SYSTEM_KO },
    { name: "quick-plan en", system: QUICK_PLAN_SYSTEM_EN },
    { name: "voice-note-digest ko", system: VOICE_NOTE_DIGEST_SYSTEM_KO },
    { name: "voice-note-digest en", system: VOICE_NOTE_DIGEST_SYSTEM_EN },
  ])("$name 지시문은 칸을 생략하라고 하지 않는다", ({ system }) => {
    // When
    const instruction = system;
    // Then
    expect(instruction).not.toMatch(/\bomit|생략/i);
  });
});
