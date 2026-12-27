import { type DateFormatContext, formatDateLabel } from '@src/shared/date/format/date-format';
import type { Instant } from '@src/shared/date/instant';
import { t } from '@src/shared/i18n';

import type { MemoExport } from '../domains/memo-export.model';
import type { Memo } from '../domains/memo.model';

interface MemoExportFormatOptions {
  exportedAt: Instant;
  context: DateFormatContext;
}

/** 다른 앱에서 그대로 읽을 글 하나. 메모의 글은 줄이거나 다듬지 않는다 */
export function formatMemoExport(
  { memos, unsavedDrafts }: MemoExport,
  { exportedAt, context }: MemoExportFormatOptions,
): string {
  const heading = [
    t('memo:document.title'),
    t('memo:document.exportedAt', { date: formatDateLabel(exportedAt, 'monthDayYear', context) }),
  ].join('\n');
  const savedEntries = memos.map(
    (memo, index) => `[${index + 1}] ${formatMemoLabel(memo, context)}\n${memo.content}`,
  );
  const unsavedEntries = unsavedDrafts.map(
    ({ content }) => `[${t('memo:document.unsaved')}]\n${content}`,
  );

  return `${[heading, ...savedEntries, ...unsavedEntries].join('\n\n')}\n`;
}

function formatMemoLabel({ createdAt, isPinned }: Memo, context: DateFormatContext): string {
  const date = formatDateLabel(createdAt, 'monthDayYear', context);

  return isPinned ? `${date} · ${t('memo:document.pinned')}` : date;
}
