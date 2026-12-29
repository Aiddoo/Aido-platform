import { HttpStatus } from "@nestjs/common";
import { ApiResponse } from "@nestjs/swagger";
import { z } from "zod";

import { EXAMPLE_TIMESTAMP, SWAGGER_DESCRIPTION } from "../constants/swagger.constant.js";
import type { ApiSuccessResponseOptions } from "../interfaces/swagger.interface.js";

export function ApiSuccessResponse({
  status = HttpStatus.OK,
  description = SWAGGER_DESCRIPTION.SUCCESS_200,
  type,
}: ApiSuccessResponseOptions): MethodDecorator {
  return ApiResponse({
    status,
    description,
    standardSchema: z.object({
      success: z.boolean().meta({ example: true }),
      data: type,
      timestamp: z.number().meta({ example: EXAMPLE_TIMESTAMP }),
    }),
  });
}

export function ApiCreatedSuccessResponse({
  description = SWAGGER_DESCRIPTION.CREATED_201,
  type,
}: Omit<ApiSuccessResponseOptions, "status">): MethodDecorator {
  return ApiSuccessResponse({ status: HttpStatus.CREATED, description, type });
}
