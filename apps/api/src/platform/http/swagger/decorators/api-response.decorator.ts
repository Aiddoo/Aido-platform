import { HttpStatus } from "@nestjs/common";
import { applyDecorators, type Type } from "@nestjs/common";
import { ApiExtraModels, getSchemaPath, ApiResponse } from "@nestjs/swagger";
import { z } from "zod";

import { EXAMPLE_TIMESTAMP, SWAGGER_DESCRIPTION } from "../constants/swagger.constant.js";
import type {
  ApiCreatedSuccessResponseOptions,
  ApiSuccessResponseOptions,
} from "../interfaces/swagger.interface.js";

function describeSuccess({
  status,
  description,
  type,
  isArray = false,
}: {
  readonly status: number;
  readonly description: string;
  readonly type: z.ZodType | Type<unknown>;
  readonly isArray?: boolean;
}): MethodDecorator {
  if (type instanceof z.ZodType) {
    return ApiResponse({ status, description, standardSchema: createSuccessSchema(type, isArray) });
  }
  const payload = { $ref: getSchemaPath(type) };
  return applyDecorators(
    ApiExtraModels(type),
    ApiResponse({
      status,
      description,
      schema: {
        type: "object",
        properties: {
          success: { type: "boolean", example: true },
          data: isArray ? { type: "array", items: payload } : payload,
          timestamp: { type: "number", example: EXAMPLE_TIMESTAMP },
        },
        required: ["success", "data", "timestamp"],
      },
    }),
  );
}

function createSuccessSchema(payload: z.ZodType, isArray = false) {
  return z.object({
    success: z.boolean().meta({ example: true }),
    data: isArray ? z.array(payload) : payload,
    timestamp: z.number().meta({ example: EXAMPLE_TIMESTAMP }),
  });
}

export function ApiSuccessResponse<T>(options: ApiSuccessResponseOptions<T>): MethodDecorator {
  const {
    status = HttpStatus.OK,
    description = SWAGGER_DESCRIPTION.SUCCESS_200,
    type,
    isArray = false,
  } = options;

  return describeSuccess({ status, description, type, isArray });
}

export function ApiCreatedSuccessResponse<T>(
  options: ApiCreatedSuccessResponseOptions<T>,
): MethodDecorator {
  return describeSuccess({
    status: HttpStatus.CREATED,
    description: options.description ?? SWAGGER_DESCRIPTION.CREATED_201,
    type: options.type,
  });
}
