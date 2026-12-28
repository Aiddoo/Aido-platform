import { z } from "zod";

import { convertStandardSchema } from "./standard-schema.converter.js";

describe("공개 Standard Schema 문서 변환", () => {
  it("이름 있는 본문을 component ref로 유지하고 id 사용자 필드를 보존한다", () => {
    // Given
    const schema = z
      .object({ id: z.string(), categoryId: z.number().int().positive() })
      .meta({ id: "ExampleDto" });

    // When
    const converted = convertStandardSchema(schema, { schemaType: "input" });

    // Then
    expect(converted).toMatchObject({
      schema: { $ref: "#/components/schemas/ExampleDto" },
      components: {
        ExampleDto: {
          properties: {
            id: { type: "string" },
            categoryId: { type: "integer", minimum: 0, exclusiveMinimum: true },
          },
          required: ["id", "categoryId"],
        },
      },
    });
  });

  it("nullable 양수의 경계를 OpenAPI 3.0의 최솟값과 배타 여부로 표현한다", () => {
    // Given
    const schema = z.object({ limit: z.number().int().positive().nullable() });

    // When
    const converted = convertStandardSchema(schema, { schemaType: "output" });

    // Then
    expect(converted).toMatchObject({
      schema: {
        properties: {
          limit: { type: "integer", nullable: true, minimum: 0, exclusiveMinimum: true },
        },
      },
    });
  });

  it("응답에서 기본값이 있는 필드는 생략할 수 있고 nullable 필드는 null을 허용한다", () => {
    // Given
    const visibility = z.enum(["PUBLIC", "PRIVATE"]);
    const schema = z.object({
      name: z.string().nullable(),
      metadata: z.record(z.string(), z.unknown()).nullable(),
      visibility: visibility.nullable().default(null),
      fallback: visibility,
    });

    // When
    const converted = convertStandardSchema(schema, { schemaType: "output" });

    // Then
    expect(converted).toEqual({
      schema: {
        type: "object",
        properties: {
          name: { type: "string", nullable: true },
          metadata: { type: "object", nullable: true, additionalProperties: {} },
          visibility: {
            type: "string",
            enum: ["PUBLIC", "PRIVATE", null],
            nullable: true,
            default: null,
          },
          fallback: { type: "string", enum: ["PUBLIC", "PRIVATE"] },
        },
        required: ["name", "metadata", "fallback"],
      },
      components: {},
    });
  });

  it("query/param 객체는 Swagger가 각 필드를 확장할 수 있게 inline으로 제공한다", () => {
    // Given
    const schema = z
      .object({
        cursor: z.string().optional(),
        limit: z.number().default(10),
        unreadOnly: z.union([z.boolean(), z.string()]).optional(),
      })
      .meta({ id: "ExampleQueryDto", apiParameter: true });

    // When
    const converted = convertStandardSchema(schema, { schemaType: "input" });

    // Then
    expect(converted).toEqual({
      schema: {
        type: "object",
        properties: {
          cursor: { type: "string" },
          limit: { type: "number", default: 10 },
          unreadOnly: { anyOf: [{ type: "boolean" }, { type: "string" }] },
        },
      },
      components: {},
    });
  });

  it("nullable 판별 합집합은 별도의 null 분기를 갖는다", () => {
    // Given
    const schema = z
      .discriminatedUnion("mode", [
        z.object({ mode: z.literal("DAY") }),
        z.object({ mode: z.literal("WEEK") }),
      ])
      .nullable();

    // When
    const result = convertStandardSchema(schema, { schemaType: "output" });

    // Then
    expect(result?.schema).not.toHaveProperty("nullable");
    expect(result?.schema).toMatchObject({
      oneOf: [
        { type: "object" },
        { type: "object" },
        { type: "string", nullable: true, enum: [null] },
      ],
    });
  });

  it("Zod가 아닌 Standard Schema는 Nest의 기본 converter에 위임한다", () => {
    // When
    const converted = convertStandardSchema({}, { schemaType: "input" });

    // Then
    expect(converted).toBeUndefined();
  });
});
