import { toOptionalText } from '@src/shared/utils/to-optional-text';

import type { CreateNudgeInput, CreateRemindNudgeInput } from '../schemas/nudge-request.schema';

export function toCreateNudgeRequest(input: CreateNudgeInput): CreateNudgeInput {
  return {
    receiverId: input.receiverId,
    todoId: input.todoId,
    message: toOptionalText(input.message),
  };
}

export function toCreateRemindNudgeRequest(input: CreateRemindNudgeInput): CreateRemindNudgeInput {
  return { receiverId: input.receiverId, message: toOptionalText(input.message) };
}
