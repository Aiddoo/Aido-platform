import { type OpenSheetOptions, useOpenSheet } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import { type TodoMoreChange, TodoMoreOptions } from '../components/todo-more-options';

type TodoMoreOptionsTarget = Pick<
  ComponentProps<typeof TodoMoreOptions>,
  'value' | 'canChangeRepeat' | 'hasSubTodos'
>;

/** 칩 줄의 "더 보기" 시트. 고른 값 하나를 돌려주고, 값 없이 닫히면 undefined다 */
export function useOpenTodoMoreOptions() {
  const openSheet = useOpenSheet();

  return (target: TodoMoreOptionsTarget, sheetOptions: OpenSheetOptions = {}) =>
    openSheet<TodoMoreChange>((close) => <TodoMoreOptions {...target} onChange={close} />, {
      ...sheetOptions,
      hasFixedHeader: true,
    });
}
