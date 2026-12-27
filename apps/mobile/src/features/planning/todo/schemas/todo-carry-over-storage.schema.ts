import { dateKeySchema } from '@src/shared/date/date-key';
import { defineStoredValue } from '@src/shared/storage/define-stored-value';

/** 어제 남은 할 일 카드를 닫은 날짜 key. 계정마다 한 칸이고 날이 바뀌면 다시 뜬다 */
export const carryOverDismissedDateStoredValue = defineStoredValue({
  key: (accountId: string) => `aido_todo_carry_over_dismissed_v1:${accountId}`,
  schema: dateKeySchema,
  fallback: null,
});
