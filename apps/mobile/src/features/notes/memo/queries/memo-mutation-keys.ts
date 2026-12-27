export const MEMO_MUTATION_KEYS = {
  all: ['memo', 'mutation'] as const,
  exportMemos: () => [...MEMO_MUTATION_KEYS.all, 'export-memos'] as const,
} as const;
