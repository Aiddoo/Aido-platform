import { z } from 'zod';

const MAX_TERM_COUNT = 10;

// 최근 검색어. 새것이 앞이다
export const todoSearchHistorySchema = z.object({ terms: z.array(z.string()) });
export type TodoSearchHistory = z.infer<typeof todoSearchHistorySchema>;

// 서버가 대소문자를 가리지 않고 찾아 대소문자만 다른 검색어는 결과가 같다
function isSameTerm(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export const TodoSearchHistoryPolicy = {
  // 이미 찾은 말은 맨 앞으로 옮기고, 한도를 넘으면 가장 오래된 말을 버린다
  withTermAdded(history: TodoSearchHistory, term: string): TodoSearchHistory {
    const { terms } = this.withTermRemoved(history, term);
    return { terms: [term, ...terms].slice(0, MAX_TERM_COUNT) };
  },

  withTermRemoved(history: TodoSearchHistory, term: string): TodoSearchHistory {
    return { terms: history.terms.filter((saved) => !isSameTerm(saved, term)) };
  },

  // 지운 말을 있던 자리에 되돌린다. 그사이 다시 찾았으면 새 자리를 그대로 둔다
  withTermRestored(
    history: TodoSearchHistory,
    { term, index }: { term: string; index: number },
  ): TodoSearchHistory {
    const { terms } = history;
    if (terms.some((saved) => isSameTerm(saved, term))) {
      return history;
    }
    return {
      terms: [...terms.slice(0, index), term, ...terms.slice(index)].slice(0, MAX_TERM_COUNT),
    };
  },
};
