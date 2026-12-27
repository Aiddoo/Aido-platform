import type { TodoEditScope, TodoRepeatFrequency, TodoVisibility } from '@aido/api/vocabulary';
import type { AnalyticsSource } from '@src/shared/analytics/event-vocabulary';

import type { TodoRepeatEnd } from '../domains/todo-repeat.model';
import type { TodoPreferenceMetrics } from '../schemas/todo-analytics-payload.schema';
import type { TodoEditedFields } from '../utils/todo-analytics';

/** 되돌린 일. reschedule은 내일 하기·오늘 하기·날짜 변경이다 */
type TodoUndoKind = 'delete' | 'reschedule';

type TodoCreationEntry = 'manual' | 'recurring';

declare module '@src/shared/analytics/event-map' {
  interface AppEventMap {
    todo_created: Partial<TodoPreferenceMetrics> & {
      source: AnalyticsSource<'manual'>;
      creation_entry: TodoCreationEntry;
      is_recurring: boolean;
      has_scheduled_time: boolean;
      is_all_day: boolean;
      visibility: TodoVisibility;
      repeat_frequency?: TodoRepeatFrequency;
      repeat_end?: TodoRepeatEnd['type'];
      sub_todo_count?: number;
      has_title_schedule?: boolean;
      is_copy?: boolean;
    };
    /** 여러 줄을 붙여넣어 한 번에 만들면 한 번이다. 할 일마다의 값은 `todo_created`가 싣는다 */
    todo_batch_created: { todo_count: number };
    todo_completed: { todo_id: number; is_completed: boolean };
    todo_deleted: { todo_id: number };
    /** 이어서 지운 것을 한 번에 되돌리면 한 번이고 `todo_count`에 개수를 싣는다 */
    todo_undo_completed: { kind: TodoUndoKind; todo_count: number };
    /** 어제 남은 할 일을 오늘로 가져왔다. 옮긴 수만 싣는다 */
    todo_carry_over_completed: { todo_count: number };
    todo_carry_over_dismissed: undefined;
    todo_edited: { todo_id: number; field?: TodoEditedFields } & Partial<TodoPreferenceMetrics>;
    todo_series_edited: { scope: TodoEditScope };
    todo_series_deleted: { scope: TodoEditScope };
    todo_series_stopped: undefined;
    todo_item_added: { todo_id: number };
    todo_item_completed: { todo_id: number; item_id: number; is_completed: boolean };
    todo_item_updated: { todo_id: number; item_id: number };
    todo_item_deleted: { todo_id: number; item_id: number };
    todo_item_reordered: { todo_id: number };
    /** 검색어와 제목은 싣지 않는다 */
    todo_search_result_tapped: { result_count: number };
    todo_reordered: { source: AnalyticsSource<'feed'> };
  }
}
