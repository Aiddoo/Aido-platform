import type { TodoPriority } from '@aido/api/vocabulary';

export const TODO_PRIORITY_STYLE = {
  NONE: { code: '', foreground: 'text-gray-5', checkbox: '' },
  HIGH: {
    code: 'P1',
    foreground: 'text-priority-high',
    checkbox: 'border-2 border-priority-high bg-priority-high/10',
  },
  MEDIUM: {
    code: 'P2',
    foreground: 'text-priority-medium',
    checkbox: 'border-2 border-priority-medium bg-priority-medium/10',
  },
  LOW: {
    code: 'P3',
    foreground: 'text-priority-low',
    checkbox: 'border-2 border-priority-low bg-priority-low/10',
  },
} as const satisfies Record<TodoPriority, { code: string; foreground: string; checkbox: string }>;
