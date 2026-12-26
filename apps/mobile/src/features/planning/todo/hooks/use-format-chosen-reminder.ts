import { useTranslation } from '@src/shared/i18n';

import { sortReminderMinutes } from '../domains/todo-reminder.model';
import type { Todo } from '../domains/todo.model';
import { formatReminderOffset } from '../utils/todo-reminder.view-model';

const OFFSET_SEPARATOR = ', ';

/** 따로 정한 알림을 말하는 함수. "10분 전 알림". 기본 알림이면 말할 것이 없어 null이다 */
export function useFormatChosenReminder(): (todo: Pick<Todo, 'reminderMinutes'>) => string | null {
  const { t } = useTranslation('todo');

  return ({ reminderMinutes }) => {
    if (reminderMinutes == null) {
      return null;
    }
    if (reminderMinutes.length === 0) {
      return t('reminders.off');
    }
    const offsets = sortReminderMinutes(reminderMinutes).map(formatReminderOffset);
    return t('reminders.chosen', { offsets: offsets.join(OFFSET_SEPARATOR) });
  };
}
