import { SuggestionActivityReaderPort } from "#api/modules/ai-assistance/suggestions/application/ports/suggestion-activity.reader.port";
import type {
  SuggestionHistoryItem,
  TodoSummaryForAnalysis,
} from "#api/modules/ai-assistance/suggestions/domain/suggestions.constants";

export class StubSuggestionActivityReader extends SuggestionActivityReaderPort {
  todos: TodoSummaryForAnalysis[] = [];
  history: SuggestionHistoryItem[] = [];
  beforeReturn: (() => Promise<void>) | null = null;

  async listRecentTodos(): Promise<TodoSummaryForAnalysis[]> {
    await this.beforeReturn?.();
    return structuredClone(this.todos);
  }

  async listRecentResponded(): Promise<SuggestionHistoryItem[]> {
    return structuredClone(this.history);
  }
}
