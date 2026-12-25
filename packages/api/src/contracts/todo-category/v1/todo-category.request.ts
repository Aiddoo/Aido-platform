import { z } from "zod";

import {
  CATEGORY_TODO_HANDLINGS,
  hexColorRegex,
  TODO_CATEGORY_ICONS,
  TODO_CATEGORY_LIMITS,
} from "../../../vocabulary/todo-category.constants.js";
import { reorderPositionSchema } from "./todo-category.common.js";

export const createTodoCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "카테고리명을 입력해주세요")
    .max(
      TODO_CATEGORY_LIMITS.NAME_MAX_LENGTH,
      `카테고리명은 ${TODO_CATEGORY_LIMITS.NAME_MAX_LENGTH}자 이하로 입력해주세요`,
    )
    .meta({
      description: `카테고리 이름 (1-${TODO_CATEGORY_LIMITS.NAME_MAX_LENGTH}자, 예: 중요한 일)`,
    }),
  color: z
    .string()
    .regex(hexColorRegex, "HEX 색상 코드 형식이 아닙니다 (예: #FF5733)")
    .meta({ description: "카테고리 색상 (HEX 7자, 예: #FF5733)" }),
  icon: z
    .enum(TODO_CATEGORY_ICONS)
    .optional()
    .meta({ description: "카테고리 그림의 key (선택, 생략하면 그림을 고르지 않은 카테고리)" }),
});

export const updateTodoCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "카테고리명을 입력해주세요")
      .max(
        TODO_CATEGORY_LIMITS.NAME_MAX_LENGTH,
        `카테고리명은 ${TODO_CATEGORY_LIMITS.NAME_MAX_LENGTH}자 이하로 입력해주세요`,
      )
      .optional()
      .meta({
        description: `카테고리 이름 (선택, 1-${TODO_CATEGORY_LIMITS.NAME_MAX_LENGTH}자, 예: 중요한 일)`,
      }),
    color: z
      .string()
      .regex(hexColorRegex, "HEX 색상 코드 형식이 아닙니다 (예: #FF5733)")
      .optional()
      .meta({ description: "카테고리 색상 (선택, HEX 7자, 예: #FF5733)" }),
    icon: z
      .enum(TODO_CATEGORY_ICONS)
      .nullable()
      .optional()
      .meta({ description: "카테고리 그림의 key (선택, null이면 지우고 생략하면 그대로 둔다)" }),
  })
  // 그림 지우기(null)도 바꾸는 요청이라 값이 아니라 보냈는지를 본다
  .refine((data) => data.name != null || data.color != null || Object.hasOwn(data, "icon"), {
    error: "카테고리명, 색상, 그림 중 하나는 입력해야 합니다",
  });

// todoHandling을 생략하면 출시 앱(1.15.0까지)의 규칙 그대로다: 할 일이 있으면 moveToCategoryId가 필요하다
export const deleteTodoCategoryQuerySchema = z
  .object({
    moveToCategoryId: z.coerce
      .number()
      .int()
      .positive("유효하지 않은 카테고리 ID입니다")
      .optional()
      .meta({ description: "할 일을 이동할 카테고리 ID (선택, 양의 정수)" }),
    todoHandling: z.enum(CATEGORY_TODO_HANDLINGS).optional().meta({
      description:
        "안의 할 일 처리 (선택). move: moveToCategoryId로 옮긴 뒤 삭제(필수), delete: 할 일·반복과 함께 삭제(moveToCategoryId 금지). 생략하면 할 일이 있을 때 moveToCategoryId가 필요하다",
    }),
  })
  .refine((query) => query.todoHandling !== "move" || query.moveToCategoryId != null, {
    error: "할 일을 옮기려면 이동할 카테고리를 지정해야 합니다",
    path: ["moveToCategoryId"],
  })
  .refine((query) => query.todoHandling !== "delete" || query.moveToCategoryId == null, {
    error: "할 일을 함께 삭제할 때는 이동할 카테고리를 지정할 수 없습니다",
    path: ["moveToCategoryId"],
  });

export const reorderTodoCategorySchema = z.object({
  targetCategoryId: z.coerce
    .number()
    .int()
    .positive("유효하지 않은 카테고리 ID입니다")
    .optional()
    .meta({ description: "기준 카테고리 ID (선택, 양의 정수)" }),
  position: reorderPositionSchema.meta({ description: "이동 위치 (BEFORE | AFTER | START | END)" }),
});

export const todoCategoryIdParamSchema = z.object({
  id: z.coerce
    .number()
    .int()
    .positive("유효하지 않은 카테고리 ID입니다")
    .meta({ description: "카테고리 ID (양의 정수, 예: 1)" }),
});
