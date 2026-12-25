import type { NudgeCooldownInfo as NudgeCooldownDto } from '@aido/api/contracts/nudge/v1';
import { toNullableInstant } from '@src/shared/date/instant';
import { toOptionalText } from '@src/shared/utils/to-optional-text';

import type { NudgeCooldown } from '../domains/nudge-cooldown.model';
import type { CreateNudgeInput, CreateRemindNudgeInput } from '../schemas/nudge-request.schema';

export function toNudgeCooldown(dto: NudgeCooldownDto): NudgeCooldown {
  return {
    canNudge: dto.canNudge,
    cooldownEndsAt: toNullableInstant(dto.cooldownEndsAt),
  };
}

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
