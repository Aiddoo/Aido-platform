import { TODO_BATCH_LIMITS, TODO_LIMITS } from '@aido/api/vocabulary';
import type { PastedTodoTitles } from '@src/features/planning/todo/domains/pasted-todo-titles.model';
import { t } from '@src/shared/i18n';
import { compact } from 'es-toolkit';

/** 붙여넣은 줄을 할 일로 나눌지 묻는 글. 버리는 줄이나 자르는 제목이 있으면 함께 알린다 */
export function formatPasteOfferDescription({
  titles,
  lineCount,
  hasShortenedTitle,
}: PastedTodoTitles): string {
  return compact([
    t('todo:paste.description'),
    lineCount > titles.length &&
      t('todo:paste.overLimit', { limit: TODO_BATCH_LIMITS.MAX_TODOS, lineCount }),
    hasShortenedTitle && t('todo:paste.shortened', { limit: TODO_LIMITS.TITLE_MAX_LENGTH }),
  ]).join(' ');
}
