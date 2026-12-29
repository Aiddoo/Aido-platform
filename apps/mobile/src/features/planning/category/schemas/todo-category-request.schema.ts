import type {
  createTodoCategorySchema,
  deleteTodoCategoryQuerySchema,
  reorderTodoCategorySchema,
  updateTodoCategorySchema,
} from '@aido/api/contracts/todo-category/v1';
import type { z } from 'zod';

export type TodoCategoryCreation = z.infer<typeof createTodoCategorySchema>;
type CategoryUpdate = z.infer<typeof updateTodoCategorySchema>;
export type TodoCategoryChange = {
  [Field in keyof CategoryUpdate]: Exclude<CategoryUpdate[Field], undefined>;
};
export type TodoCategoryRemoval = z.infer<typeof deleteTodoCategoryQuerySchema>;
export type TodoCategoryReorder = z.infer<typeof reorderTodoCategorySchema>;
