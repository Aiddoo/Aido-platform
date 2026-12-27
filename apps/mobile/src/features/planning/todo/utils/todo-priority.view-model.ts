import type { TodoPriority } from '@aido/api/vocabulary';

/** stampLine은 끝내지 않은 도장의 테두리 색이다 */
export const TODO_PRIORITY_STYLE = {
  NONE: { code: '', foreground: 'text-muted', stampLine: 'text-outline' },
  HIGH: { code: 'P1', foreground: 'text-priority-high', stampLine: 'text-priority-high' },
  MEDIUM: { code: 'P2', foreground: 'text-priority-medium', stampLine: 'text-priority-medium' },
  LOW: { code: 'P3', foreground: 'text-priority-low', stampLine: 'text-priority-low' },
} as const satisfies Record<
  TodoPriority,
  { code: string; foreground: string; stampLine: `text-${string}` }
>;
