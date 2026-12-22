import { useTodoHighlightStore } from '@src/bootstrap/providers/di-context';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { useTodoSheetDateKey } from '@src/features/planning/todo/hooks/use-todo-params';
import { addDaysToDateKey, type DateKey } from '@src/shared/date/date-key';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import { useAppToast } from '@src/shared/ui';

/**
 * 만든 할 일이 어디에 생겼는지 알린다. 보던 날이면 토스트 없이 그 줄만 잠깐 밝히고,
 * 다른 날이면 그 날로 가는 버튼이 달린 토스트를 띄운다
 */
export function useNotifyTodoCreated(): (todo: Pick<Todo, 'id' | 'startDate'>) => void {
  const { t } = useTranslation('todo');
  const toast = useAppToast();
  const [viewedDate] = useTodoSheetDateKey();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const todoHighlightStore = useTodoHighlightStore();

  const formatAddedLabel = (startDate: DateKey) => {
    if (startDate === todayKey) {
      return t('toast.addedToday');
    }
    if (startDate === addDaysToDateKey(todayKey, 1)) {
      return t('toast.addedTomorrow');
    }
    return t('toast.addedOnDate', {
      date: formatYearAwareDateKeyLabel(startDate, todayKey, dateFormatContext),
    });
  };

  return ({ id, startDate }) => {
    if (startDate === viewedDate) {
      todoHighlightStore.highlight(id);

      return;
    }
    toast.success(formatAddedLabel(startDate), {
      action: {
        label: t('toast.viewAdded'),
        onPress: () => {
          dismissToTab({ pathname: '/feed', params: { date: startDate } });
          todoHighlightStore.highlight(id);
        },
      },
    });
  };
}
