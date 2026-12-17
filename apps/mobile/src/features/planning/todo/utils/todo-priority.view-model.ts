import type { TodoPriority } from '@aido/api/vocabulary';

export const TODO_PRIORITY_STYLE = {
  NONE: { code: '', foreground: 'text-gray-5', checkbox: '' },
  HIGH: {
    code: 'P1',
    foreground: 'text-[#BD2850] dark:text-[#FF84A5]',
    checkbox:
      'border-2 border-[#BD2850] bg-[#BD2850]/10 dark:border-[#FF84A5] dark:bg-[#FF84A5]/10',
  },
  MEDIUM: {
    code: 'P2',
    foreground: 'text-[#7353B2] dark:text-[#BC9CFB]',
    checkbox:
      'border-2 border-[#7353B2] bg-[#7353B2]/10 dark:border-[#BC9CFB] dark:bg-[#BC9CFB]/10',
  },
  LOW: {
    code: 'P3',
    foreground: 'text-[#146CA9] dark:text-[#75BCF9]',
    checkbox:
      'border-2 border-[#146CA9] bg-[#146CA9]/10 dark:border-[#75BCF9] dark:bg-[#75BCF9]/10',
  },
} as const satisfies Record<TodoPriority, { code: string; foreground: string; checkbox: string }>;
