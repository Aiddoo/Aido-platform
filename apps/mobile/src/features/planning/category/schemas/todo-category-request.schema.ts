import type {
  createTodoCategorySchema,
  deleteTodoCategoryQuerySchema,
  reorderTodoCategorySchema,
  updateTodoCategorySchema,
} from '@aido/api/contracts/todo-category/v1';
import type { z } from 'zod';

export type TodoCategoryCreation = z.infer<typeof createTodoCategorySchema>;
export type TodoCategoryChange = z.infer<typeof updateTodoCategorySchema>;
export type TodoCategoryRemoval = z.infer<typeof deleteTodoCategoryQuerySchema>;
export type TodoCategoryReorder = z.infer<typeof reorderTodoCategorySchema>;
