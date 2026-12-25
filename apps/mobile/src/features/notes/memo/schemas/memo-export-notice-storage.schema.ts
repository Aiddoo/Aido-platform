import { defineStoredValue } from '@src/shared/storage/define-stored-value';
import { z } from 'zod';

/** 메모 내보내기 안내를 닫았는지. 계정마다 한 칸이고, 로그아웃해도 남아 다시 띄우지 않는다 */
export const memoExportNoticeStoredValue = defineStoredValue({
  key: (accountId: string) => `aido_memo_export_notice_dismissed_v1:${accountId}`,
  schema: z.literal('dismissed'),
  fallback: null,
});
