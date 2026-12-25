import { z } from 'zod';

// 가져오기를 더 권하지 않는 이유. dismissed: 사용자가 닫음, hasTodo: 서버가 할 일이 있는 계정이라고 답함
export const todoImportOfferClosedReasonSchema = z.enum(['dismissed', 'hasTodo']);

// 캘린더 가져오기를 이 계정에 권할지 정하는 값. 할 일이 있는지는 할 일 기능이 준 값이다
const todoImportOfferSchema = z.object({
  closedReason: todoImportOfferClosedReasonSchema.nullable(),
  // settings: OS가 다시 묻지 않아 설정 앱에서만 켤 수 있다
  calendarAccess: z.enum(['granted', 'ask', 'settings']),
  // 오늘 목록에 할 일이 보인다. 낙관적으로 더한 줄은 실패하면 되돌아가 기록의 근거로 쓰지 않는다
  hasTodayTodo: z.boolean(),
  // 서버의 할 일 기록(만들었거나 가져왔다). 아직 묻지 않았거나 읽지 못했으면 null이다
  hasTodoRecord: z.boolean().nullable(),
});
export type TodoImportOffer = z.infer<typeof todoImportOfferSchema>;

export const TodoImportOfferPolicy = {
  // 닫혔거나 설정에서만 켤 수 있는 거절이면 권하지 않으니 묻지 않는다. 오늘 할 일이 보이면 이미 할 일이 있는 계정이다
  shouldAskTodoRecord(offer: TodoImportOffer): boolean {
    return offer.closedReason == null && offer.calendarAccess !== 'settings' && !offer.hasTodayTodo;
  },

  // 할 일이 하나도 없다고 서버 기록으로 확인한 계정에만 권한다
  isOffered(offer: TodoImportOffer): boolean {
    return this.shouldAskTodoRecord(offer) && offer.hasTodoRecord === false;
  },

  // 서버가 할 일이 있다고 답했고 아직 남긴 이유가 없으면 기기에 남겨 다시 묻지 않는다
  shouldRememberHasTodo(offer: TodoImportOffer): boolean {
    return offer.closedReason == null && offer.hasTodoRecord === true;
  },
};
