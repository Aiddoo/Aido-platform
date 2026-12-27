import { timeOfDaySchema } from '@aido/api/common';
import { todoCategoryIdParamSchema } from '@aido/api/contracts/todo-category/v1';
import { todoDetailsParamSchema } from '@aido/api/contracts/todo-comment/v1';
import { todoItemIdParamSchema } from '@aido/api/contracts/todo/v1';
import { routeIntegerStringSchema } from '@src/shared/schemas/route-params.schema';
import { z } from 'zod';

import { feedParamsSchema } from './feed-params.schema';

export const todoParamsSchema = z.object({
  todoId: routeIntegerStringSchema.pipe(todoDetailsParamSchema.shape.todoId),
});

export const subTodoParamsSchema = todoParamsSchema.extend({
  subTodoId: routeIntegerStringSchema.pipe(todoItemIdParamSchema.shape.itemId),
});

export const todoSheetDateParamsSchema = feedParamsSchema.pick({ date: true });

/** 할 일 추가 시트의 시작 값. 다른 화면이 제안한 카테고리·제목·시각, "하나 더 만들기"로 가져올 할 일이다. 잘못된 값은 버리고 빈 시트로 연다 */
export const todoCreateParamsSchema = z.object({
  categoryId: routeIntegerStringSchema
    .pipe(todoCategoryIdParamSchema.shape.id)
    .optional()
    .catch(undefined),
  /** 말한 글은 한도를 넘어도 버리지 않고 채워 줄이게 한다 */
  title: z.string().trim().min(1).optional().catch(undefined),
  time: timeOfDaySchema.optional().catch(undefined),
  /** 시트를 여는 대신 할 일 화면의 고양이가 듣기를 시작한다 */
  // oxlint-disable-next-line aido/route-param-name -- 이미 나간 주소다
  startVoice: z.literal('1').optional().catch(undefined),
  copyTodoId: routeIntegerStringSchema
    .pipe(todoDetailsParamSchema.shape.todoId)
    .optional()
    .catch(undefined),
});
