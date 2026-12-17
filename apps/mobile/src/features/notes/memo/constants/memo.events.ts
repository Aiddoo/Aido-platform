import type { TodoPreferenceMetrics } from '@src/features/planning/todo/schemas/todo-analytics-payload.schema';
import type { AnalyticsSource } from '@src/shared/analytics/event-vocabulary';

declare module '@src/shared/analytics/event-map' {
  interface AppEventMap {
    memo_created: undefined;
    memo_updated: { memo_id: number };
    memo_deleted: { memo_id: number };
    memo_pin_toggled: { memo_id: number; is_pinned: boolean };
    memo_converted_to_todo: { memo_id: number } & Partial<TodoPreferenceMetrics>;
    memo_converted_to_todos: { memo_id: number; todo_count: number; source: AnalyticsSource<'ai'> };
    ai_parse_used: { success: boolean };
  }
}
