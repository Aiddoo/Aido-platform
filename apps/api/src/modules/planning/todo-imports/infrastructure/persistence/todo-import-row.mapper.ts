import { z } from "zod";

import type {
  todoImport as todoImportTable,
  todoImportItem as todoImportItemTable,
} from "#api/platform/database/schema/planning.schema";

import type { TodoImportId } from "../../domain/todo-import-id.vo.js";
import { TodoImportItem } from "../../domain/todo-import-item.vo.js";
import { TodoImport } from "../../domain/todo-import.aggregate.js";

type TodoImportRow = typeof todoImportTable.$inferSelect;
type TodoImportInsertRow = typeof todoImportTable.$inferInsert;
type TodoImportItemRow = Pick<
  typeof todoImportItemTable.$inferSelect,
  "sourceKey" | "collectionKey" | "title" | "startDate" | "endDate" | "localTime"
>;
type TodoImportItemInsertRow = typeof todoImportItemTable.$inferInsert;

// 확정·진행 상태를 저장할 때 JSONB도 다시 쓰므로 모르는 칸은 보존한다.
const targetsSchema = z.array(
  z.discriminatedUnion("kind", [
    z.looseObject({
      kind: z.literal("NEW_CATEGORY"),
      targetKey: z.string(),
      name: z.string(),
      color: z.string(),
      categoryId: z.int().positive().nullable(),
    }),
    z.looseObject({
      kind: z.literal("EXISTING_CATEGORY"),
      targetKey: z.string(),
      categoryId: z.int().positive(),
    }),
  ]),
);
const collectionsSchema = z.array(
  z.looseObject({
    collectionKey: z.string(),
    targetKey: z.string(),
    expectedItemCount: z.int().nonnegative(),
  }),
);

export function toTodoImport(row: TodoImportRow): TodoImport {
  return TodoImport.reconstitute({
    ...row,
    targets: targetsSchema.parse(row.targets),
    collections: collectionsSchema.parse(row.collections),
  });
}

export function toTodoImportRow(todoImport: TodoImport): TodoImportInsertRow {
  return todoImport.toPrimitives();
}

export function toTodoImportItem(row: TodoImportItemRow): TodoImportItem {
  return TodoImportItem.reconstitute(row);
}

export function toTodoImportItemRow(
  importId: TodoImportId,
  item: TodoImportItem,
): TodoImportItemInsertRow {
  return { ...item.value, importId: importId.value, status: "PENDING" };
}
