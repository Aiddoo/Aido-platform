import { getSchemaPath, type StandardSchemaConverter } from "@nestjs/swagger";
import { isPlainObject } from "es-toolkit";
import { z } from "zod";

const NULL_SCHEMA = z.toJSONSchema(z.null(), { target: "openapi-3.0" });

function includeNull(schema: z.core.JSONSchema.BaseSchema): void {
  if (!schema.nullable) {
    return;
  }
  if (schema.enum && !schema.enum.includes(null)) {
    schema.enum = [...schema.enum, null];
  }
  // OpenAPI 3.0의 nullable은 바로 옆에 type이 있어야 한다. 조합과 참조에는 null 분기를 둔다.
  if (schema.type != null) {
    return;
  }
  if (schema.oneOf) {
    schema.oneOf = [...schema.oneOf, NULL_SCHEMA];
  } else if (schema.anyOf) {
    schema.anyOf = [...schema.anyOf, NULL_SCHEMA];
  } else if (schema.allOf) {
    schema.anyOf = [{ allOf: schema.allOf }, NULL_SCHEMA];
    delete schema.allOf;
  } else {
    return;
  }
  delete schema.nullable;
}

export function convertStandardSchema(
  ...[schema]: Parameters<StandardSchemaConverter>
): ReturnType<StandardSchemaConverter> {
  if (!(schema instanceof z.ZodType)) {
    return undefined;
  }

  const { definitions, ...root } = z.toJSONSchema(schema, {
    target: "openapi-3.0",
    // 응답도 검증에 들어간 JSON을 그대로 보내므로 기본값이 있는 필드는 생략할 수 있다.
    io: "input",
    override: ({ jsonSchema }) => {
      delete jsonSchema.apiParameter;
      includeNull(jsonSchema);
    },
  });

  const components: Record<string, unknown> = isPlainObject(definitions) ? definitions : {};
  const metadata = schema.meta();
  if (metadata?.id && metadata.apiParameter === true) {
    const { [metadata.id]: parameter, ...nested } = components;
    return { schema: parameter, components: nested };
  }
  return { schema: metadata?.id ? { $ref: getSchemaPath(metadata.id) } : root, components };
}
