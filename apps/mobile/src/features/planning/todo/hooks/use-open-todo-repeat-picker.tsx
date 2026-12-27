import { type OpenSheetOptions, useOpenSheet } from '@src/shared/ui';

import { TodoRepeatPicker } from '../components/todo-repeat-picker';
import type { TodoRepeatChoice, TodoSchedule } from '../domains/todo-schedule.model';

/** 반복 고르기 시트. 저장이 반복 때문에 거절되면 제출하는 쪽도 다시 연다. 값 없이 닫히면 undefined다 */
export function useOpenTodoRepeatPicker() {
  const openSheet = useOpenSheet();

  return (value: TodoRepeatChoice, sheetOptions: OpenSheetOptions = {}) =>
    openSheet<Pick<TodoSchedule, 'startDate' | 'repeat'>>(
      (close) => <TodoRepeatPicker value={value} onChange={close} onCancel={() => close()} />,
      { ...sheetOptions, hasFixedHeader: true },
    );
}
