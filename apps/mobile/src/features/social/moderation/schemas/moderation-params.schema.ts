import { userIdParamSchema } from '@aido/api/contracts/follow/v1';
import { todoCommentIdSchema } from '@aido/api/contracts/todo-comment/v1';
import { userReportTargetTypeSchema } from '@aido/api/contracts/user-report/v1';
import { todoParamsSchema } from '@src/features/planning/todo/schemas/todo-params.schema';
import { z } from 'zod';

export const blockUserParamsSchema = userIdParamSchema.extend({
  name: z.string().trim().min(1),
});

export const commentReportParamsSchema = todoParamsSchema.extend({
  commentId: todoCommentIdSchema,
});

/** 폴더의 userId가 신고할 사람이고, 쿼리는 그 사람의 무엇을 신고하는지와 시트에 보일 이름·글이다 */
export const userReportParamsSchema = userIdParamSchema
  .extend({
    name: z.string().trim().min(1),
    targetType: userReportTargetTypeSchema.extract(['PROFILE', 'NUDGE_MESSAGE', 'CHEER_MESSAGE']),
    targetId: z.string().trim().min(1).optional(),
    /** 신고하는 글. 없어도 신고할 수 있다 */
    content: z.string().trim().min(1).optional().catch(undefined),
  })
  .refine(({ targetType, targetId }) => (targetType === 'PROFILE') === (targetId == null));
