import { NUDGE_REPLY_KINDS } from '@aido/api/vocabulary';
import { instantSchema } from '@src/shared/date/instant';
import { cursorPageSchema } from '@src/shared/domains/cursor-page.model';
import { match } from 'ts-pattern';
import { z } from 'zod';

export const nudgeInteractionSchema = z.object({
  id: z.number(),
  senderId: z.string(),
  senderName: z.string().nullable(),
  senderUserTag: z.string(),
  senderProfileImage: z.string().nullable(),
  receiverId: z.string(),
  receiverName: z.string().nullable(),
  receiverUserTag: z.string(),
  receiverProfileImage: z.string().nullable(),
  todoId: z.number(),
  // 비공개 등으로 할 일에 접근할 수 없으면 제목·완료 여부 둘 다 null이다
  todoTitle: z.string().nullable(),
  isTodoCompleted: z.boolean().nullable(),
  message: z.string().nullable(),
  replyKind: z.enum(NUDGE_REPLY_KINDS).nullable(),
  thankedAt: instantSchema.nullable(),
  createdAt: instantSchema,
  isAvailable: z.boolean(),
});
export type NudgeInteraction = z.infer<typeof nudgeInteractionSchema>;

const nudgeInteractionPageSchema = cursorPageSchema(nudgeInteractionSchema, z.number());
export type NudgeInteractionPage = z.infer<typeof nudgeInteractionPageSchema>;

const nudgeInteractionStatusSchema = z.enum([
  'UNAVAILABLE',
  'THANKED',
  'COMPLETED',
  'REPLIED',
  'WAITING',
]);
export type NudgeInteractionStatus = z.infer<typeof nudgeInteractionStatusSchema>;

type NudgeResponseStage =
  | 'unavailable'
  | 'sentUnavailable'
  | 'reply'
  | 'thanksPrompt'
  | 'thanked'
  | 'status';

export const NudgeInteractionPolicy = {
  getNudgeInteractionStatus(nudge: NudgeInteraction): NudgeInteractionStatus {
    return match({
      isAvailable: nudge.isAvailable,
      isTodoCompleted: nudge.isTodoCompleted,
      hasReply: nudge.replyKind != null,
      isThanked: nudge.thankedAt != null,
    })
      .returnType<NudgeInteractionStatus>()
      .with({ isAvailable: false }, () => 'UNAVAILABLE')
      .with({ isThanked: true }, () => 'THANKED')
      .with({ hasReply: true }, () => 'REPLIED')
      .with({ isTodoCompleted: true }, () => 'COMPLETED')
      .with({ hasReply: false }, () => 'WAITING')
      .exhaustive();
  },

  isReceivedBy(nudge: NudgeInteraction, userId: string): boolean {
    return nudge.receiverId === userId;
  },

  // 답할 수 없다는 말은 받은 사람에게만 맞아 보낸 사람을 따로 가른다.
  // 받은 사람은 끝나지 않은 할 일이면 답장이 먼저고, 완료된 뒤에는 고맙다고 했는지로 가른다
  getResponseStage(nudge: NudgeInteraction, userId: string): NudgeResponseStage {
    return match({
      status: this.getNudgeInteractionStatus(nudge),
      isReceived: this.isReceivedBy(nudge, userId),
      isTodoCompleted: nudge.isTodoCompleted === true,
    })
      .returnType<NudgeResponseStage>()
      .with({ status: 'UNAVAILABLE', isReceived: true }, () => 'unavailable')
      .with({ status: 'UNAVAILABLE' }, () => 'sentUnavailable')
      .with({ isReceived: true, isTodoCompleted: false }, () => 'reply')
      .with({ status: 'THANKED' }, () => 'thanked')
      .with({ isReceived: true }, () => 'thanksPrompt')
      .with({ isReceived: false }, () => 'status')
      .exhaustive();
  },
};
