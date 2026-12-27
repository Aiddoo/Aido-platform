export const REPORT_MUTATION_KEYS = {
  all: ['report', 'mutation'] as const,
  createFirstReport: () => [...REPORT_MUTATION_KEYS.all, 'create-first-report'] as const,
} as const;
