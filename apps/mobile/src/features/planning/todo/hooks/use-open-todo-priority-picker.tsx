import type { TodoPriority } from '@aido/api/vocabulary';
import { type OpenSheetOptions, useOpenSheet } from '@src/shared/ui';

import { TodoPriorityPicker } from '../components/todo-priority-picker';

/** 우선순위 고르기 시트. 값 없이 닫히면 undefined다 */
export function useOpenTodoPriorityPicker() {
  const openSheet = useOpenSheet();

  return (priority: TodoPriority, sheetOptions: OpenSheetOptions = {}) =>
    openSheet<TodoPriority>(
      (close) => <TodoPriorityPicker value={priority} onChange={close} onCancel={() => close()} />,
      { ...sheetOptions, hasFixedHeader: true },
    );
}
