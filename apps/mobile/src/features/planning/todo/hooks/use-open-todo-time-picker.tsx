import type { DateKey } from '@src/shared/date/date-key';
import { type OpenSheetOptions, QueryErrorBoundary, useOpenSheet } from '@src/shared/ui';
import { Suspense } from 'react';

import { TodoTimePicker, type TodoTimeValue } from '../components/todo-time-picker';
import type { TodoRepeat } from '../domains/todo-repeat.model';

interface TodoTimePickerTarget extends TodoTimeValue {
  startDate: DateKey;
  repeat: TodoRepeat | null;
}

interface OpenTodoTimePickerOptions extends OpenSheetOptions {
  initialView: 'time' | 'reminders';
}

/** 시간·알림 고르기 시트. 값 없이 닫히면 undefined다 */
export function useOpenTodoTimePicker() {
  const openSheet = useOpenSheet();

  return (
    value: TodoTimePickerTarget,
    { initialView, ...sheetOptions }: OpenTodoTimePickerOptions,
  ) =>
    openSheet<TodoTimeValue>(
      (close) => (
        <QueryErrorBoundary fallback={TodoTimePicker.Error}>
          <Suspense fallback={<TodoTimePicker.Loading />}>
            <TodoTimePicker
              initialView={initialView}
              isRecurring={value.repeat != null}
              value={value}
              onChange={close}
              onCancel={() => close()}
            />
          </Suspense>
        </QueryErrorBoundary>
      ),
      { ...sheetOptions, hasFixedHeader: true },
    );
}
