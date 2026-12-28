import { z } from 'zod';

const countSchema = z.int().nonnegative();

const todoResourceLimitSchema = z.object({
  maxPerCategory: countSchema,
  roomLeft: countSchema,
});

const todoResourceLimitsSchema = todoResourceLimitSchema.pick({ maxPerCategory: true }).extend({
  roomLeftByCategoryId: z.record(z.string(), countSchema),
});

export type TodoResourceLimits = z.infer<typeof todoResourceLimitsSchema>;
export type TodoResourceLimit = z.infer<typeof todoResourceLimitSchema>;

export const TodoResourceLimitsPolicy = {
  findCategoryLimit(
    limits: TodoResourceLimits,
    categoryId: number | null,
  ): TodoResourceLimit | null {
    const { maxPerCategory, roomLeftByCategoryId } = limits;
    if (categoryId == null) {
      return { maxPerCategory, roomLeft: maxPerCategory };
    }

    const roomLeft = roomLeftByCategoryId[categoryId];
    return roomLeft == null ? null : { maxPerCategory, roomLeft };
  },
};
