import { z } from 'zod';

const countSchema = z.int().nonnegative();

const todoResourceLimitSchema = z.object({
  maxPerCategory: countSchema,
  roomLeft: countSchema,
});

const todoResourceLimitsSchema = todoResourceLimitSchema.pick({ maxPerCategory: true }).extend({
  categories: z.array(z.object({ id: z.int().positive(), roomLeft: countSchema })),
});

export type TodoResourceLimits = z.infer<typeof todoResourceLimitsSchema>;
export type TodoResourceLimit = z.infer<typeof todoResourceLimitSchema>;

export const TodoResourceLimitsPolicy = {
  findCategoryLimit(
    limits: TodoResourceLimits,
    categoryId: number | null,
  ): TodoResourceLimit | null {
    const { maxPerCategory, categories } = limits;
    if (categoryId == null) {
      return { maxPerCategory, roomLeft: maxPerCategory };
    }

    const category = categories.find(({ id }) => id === categoryId);
    return category == null ? null : { maxPerCategory, roomLeft: category.roomLeft };
  },
};
