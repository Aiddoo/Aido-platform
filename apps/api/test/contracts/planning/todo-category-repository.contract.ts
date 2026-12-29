import { ErrorCode } from "@aido/api/errors";

import type { TodoCategoryRepositoryPort } from "#api/modules/planning/todo-categories/application/ports/todo-category.repository.port";
import { TodoCategoryId } from "#api/modules/planning/todo-categories/domain/todo-category-id.vo";
import type {
  TodoCategory,
  TodoCategoryPrimitives,
} from "#api/modules/planning/todo-categories/domain/todo-category.aggregate";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createTodoCategoryFixture } from "#test/fixtures/planning/todo-category.fixture";
import {
  TODO_FIXTURE_NOW,
  TODO_FIXTURE_OTHER_USER_ID,
  TODO_FIXTURE_USER_ID,
} from "#test/fixtures/planning/todo.fixture";

const LATER = TODO_FIXTURE_NOW.add({ minutes: 1 });

// 고칠 수 있는 칸이 늘었는데 여기서 빠뜨리면 컴파일이 실패한다
const CHANGED_COLUMNS = {
  name: "운동",
  color: "#000000",
  icon: "paw",
  sortOrder: 3,
  updatedAt: LATER,
} satisfies Omit<TodoCategoryPrimitives, "id" | "userId" | "createdAt">;

export interface TodoCategoryRepositoryContractContext {
  readonly categoryRepository: TodoCategoryRepositoryPort;
  /** 그 카테고리에 사용자의 할 일 하나를 만든다. 개수·옮기기를 확인할 때만 쓴다. */
  seedTodo(categoryId: number, options?: { readonly completed?: boolean }): Promise<void>;
}

async function insertCategory(
  repository: TodoCategoryRepositoryPort,
  overrides: Partial<TodoCategoryPrimitives> = {},
): Promise<TodoCategory> {
  const category = createTodoCategoryFixture({
    id: (await repository.nextId()).value,
    ...overrides,
  });
  await repository.insert(category);
  return category;
}

export function describeTodoCategoryRepositoryContract(
  createContext: () => Promise<TodoCategoryRepositoryContractContext>,
): void {
  describe("카테고리 저장소 계약", () => {
    it("넣은 카테고리는 주인에게만 보이고 같은 값으로 복원된다", async () => {
      // Given
      const { categoryRepository } = await createContext();
      const category = await insertCategory(categoryRepository, {
        name: "운동",
        color: "#112233",
        icon: "yarn",
        sortOrder: 3,
        createdAt: TODO_FIXTURE_NOW,
        updatedAt: TODO_FIXTURE_NOW.add({ seconds: 1 }),
      });

      // When
      const found = await categoryRepository.findByIdAndUserId(
        category.id,
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
      );
      const foreign = await categoryRepository.findByIdAndUserId(
        category.id,
        UserId.reconstitute(TODO_FIXTURE_OTHER_USER_ID),
      );

      // Then
      expect(found?.toPrimitives()).toEqual(category.toPrimitives());
      expect(foreign).toBeNull();
    });

    it("같은 사용자 안 이름이 겹치면 넣기·고치기 모두 TODO_CATEGORY_0853이고 다른 사용자는 괜찮다", async () => {
      // Given
      const { categoryRepository } = await createContext();
      await insertCategory(categoryRepository, { name: "업무" });
      const other = await insertCategory(categoryRepository, { name: "개인", sortOrder: 1 });
      const foreign = await insertCategory(categoryRepository, {
        userId: TODO_FIXTURE_OTHER_USER_ID,
        name: "업무",
      });

      // When
      const [inserted] = await Promise.allSettled([
        insertCategory(categoryRepository, { name: "업무", sortOrder: 2 }),
      ]);
      other.updateDetails({ name: "업무" }, LATER);
      const [renamed] = await Promise.allSettled([categoryRepository.save(other)]);
      const isNameTaken = await categoryRepository.existsByUserIdAndName(
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
        "업무",
        other.id,
      );
      const saved = await categoryRepository.findByIdAndUserId(foreign.id, foreign.userId);

      // Then
      const duplicated = {
        status: "rejected",
        reason: { errorCode: ErrorCode.TODO_CATEGORY_0853, details: { name: "업무" } },
      };
      expect(inserted).toMatchObject(duplicated);
      expect(renamed).toMatchObject(duplicated);
      expect(isNameTaken).toBe(true);
      expect(saved?.name.value).toBe("업무");
    });

    it("save는 이름·색·순서·수정 시각을 쓰고 다시 읽으면 같은 값이다", async () => {
      // Given
      const { categoryRepository } = await createContext();
      const category = await insertCategory(categoryRepository, { name: "업무", color: "#FFB3B3" });

      // When
      category.updateDetails({ color: "#000000" }, LATER);
      category.moveTo(3, LATER);
      await categoryRepository.save(category);

      // Then
      const saved = await categoryRepository.findByIdAndUserId(category.id, category.userId);
      expect(saved?.toPrimitives()).toEqual(category.toPrimitives());
      expect(category.toPrimitives()).toMatchObject({
        name: "업무",
        color: "#000000",
        sortOrder: 3,
        updatedAt: LATER,
      });
    });

    it("save는 고칠 수 있는 칸을 한 번에 모두 쓰고 주인과 만든 시각은 그대로 둔다", async () => {
      // Given
      const { categoryRepository } = await createContext();
      const inserted = await insertCategory(categoryRepository, { name: "업무", color: "#FFB3B3" });
      const category = createTodoCategoryFixture({
        ...inserted.toPrimitives(),
        ...CHANGED_COLUMNS,
      });

      // When
      await categoryRepository.save(category);

      // Then
      const saved = await categoryRepository.findByIdAndUserId(category.id, category.userId);
      expect(saved?.toPrimitives()).toEqual({ ...inserted.toPrimitives(), ...CHANGED_COLUMNS });
    });

    it.each([
      { title: "그림을 고르지 않은 카테고리에 그림을 저장한다", before: null, after: "paw" },
      { title: "고른 그림을 지운다", before: "paw", after: null },
    ] as const)("save는 $title", async ({ before, after }) => {
      // Given
      const { categoryRepository } = await createContext();
      const category = await insertCategory(categoryRepository, { icon: before });

      // When
      category.updateDetails({ icon: after }, LATER);
      await categoryRepository.save(category);

      // Then
      const saved = await categoryRepository.findByIdAndUserId(category.id, category.userId);
      const [listed] = await categoryRepository.listByUserId(category.userId);
      expect(saved?.toPrimitives().icon).toBe(after);
      expect(listed?.icon).toBe(after);
    });

    it("목록은 정렬 순서·id 순이고 할 일 개수를 함께 준다", async () => {
      // Given
      const context = await createContext();
      const later = await insertCategory(context.categoryRepository, {
        name: "나중",
        sortOrder: 1,
      });
      const first = await insertCategory(context.categoryRepository, {
        name: "먼저",
        sortOrder: 0,
      });
      await insertCategory(context.categoryRepository, {
        userId: TODO_FIXTURE_OTHER_USER_ID,
        name: "남의 것",
      });
      await context.seedTodo(later.id.value);
      await context.seedTodo(later.id.value);

      // When
      const list = await context.categoryRepository.listByUserId(
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
      );
      const single = await context.categoryRepository.findByIdWithCount(later.id);

      // Then
      expect(list.map((category) => [category.id, category.todoCount])).toEqual([
        [first.id.value, 0],
        [later.id.value, 2],
      ]);
      expect(single?.todoCount).toBe(2);
    });

    it("소유 id 목록은 넘긴 id 가운데 그 사용자 카테고리만 준다", async () => {
      // Given
      const { categoryRepository } = await createContext();
      const owned = await insertCategory(categoryRepository, { name: "가" });
      const foreign = await insertCategory(categoryRepository, {
        userId: TODO_FIXTURE_OTHER_USER_ID,
        name: "나",
      });

      // When
      const ownedIds = await categoryRepository.listOwnedIds(
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
        [owned.id, foreign.id, TodoCategoryId.reconstitute(owned.id.value + 1000)],
      );
      const none = await categoryRepository.listOwnedIds(
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
        [],
      );

      // Then
      expect([...ownedIds]).toEqual([owned.id.value]);
      expect(none.size).toBe(0);
    });

    it("개수·최대 순서·이름 목록은 그 사용자 것만 보고 없으면 최대 순서는 -1이다", async () => {
      // Given
      const { categoryRepository } = await createContext();
      const empty = await categoryRepository.getMaxSortOrder(
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
      );
      await insertCategory(categoryRepository, { name: "가", sortOrder: 4 });
      await insertCategory(categoryRepository, {
        userId: TODO_FIXTURE_OTHER_USER_ID,
        name: "나",
        sortOrder: 9,
      });

      // When
      const count = await categoryRepository.countByUserId(
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
      );
      const max = await categoryRepository.getMaxSortOrder(
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
      );
      const names = await categoryRepository.listNamesByUserId(
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
      );

      // Then
      expect({ empty, count, max, names: [...names] }).toEqual({
        empty: -1,
        count: 1,
        max: 4,
        names: ["가"],
      });
    });

    it("순서 밀기는 그 사용자 구간 안 카테고리만 옮기고 옮긴 수를 돌려준다", async () => {
      // Given
      const { categoryRepository } = await createContext();
      const categories: TodoCategory[] = [];
      for (const sortOrder of [0, 1, 2]) {
        categories.push(
          await insertCategory(categoryRepository, { name: `카테고리 ${sortOrder}`, sortOrder }),
        );
      }
      await insertCategory(categoryRepository, {
        userId: TODO_FIXTURE_OTHER_USER_ID,
        name: "남의 것",
        sortOrder: 1,
      });

      // When
      const shifted = await categoryRepository.shiftSortOrders(
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
        { fromSortOrder: 1, toSortOrder: null, delta: 1 },
      );

      // Then
      const sortOrders = [];
      for (const category of categories) {
        sortOrders.push(
          (
            await categoryRepository.findByIdAndUserId(
              category.id,
              UserId.reconstitute(TODO_FIXTURE_USER_ID),
            )
          )?.sortOrder,
        );
      }
      expect({ shifted, sortOrders }).toEqual({ shifted: 2, sortOrders: [0, 2, 3] });
    });

    it("할 일을 옮긴 뒤 지우면 옮긴 카테고리에 할 일이 남고 지운 카테고리는 없다", async () => {
      // Given
      const context = await createContext();
      const userId = UserId.reconstitute(TODO_FIXTURE_USER_ID);
      const source = await insertCategory(context.categoryRepository, { name: "옛것" });
      const target = await insertCategory(context.categoryRepository, {
        name: "새것",
        sortOrder: 1,
      });
      await context.seedTodo(source.id.value);
      await context.seedTodo(source.id.value, { completed: true });

      // When
      await context.categoryRepository.moveTodosToCategory(userId, source.id, target.id);
      await context.categoryRepository.delete(source.id);

      // Then
      expect(await context.categoryRepository.countTodos(userId, target.id)).toEqual({
        total: 2,
        completed: 1,
      });
      expect(
        await context.categoryRepository.findByIdAndUserId(
          source.id,
          UserId.reconstitute(TODO_FIXTURE_USER_ID),
        ),
      ).toBeNull();
    });

    it("할 일 수는 그 사용자의 그 카테고리만 센다", async () => {
      // Given
      const context = await createContext();
      const category = await insertCategory(context.categoryRepository);
      await context.seedTodo(category.id.value, { completed: true });

      // When
      const own = await context.categoryRepository.countTodos(
        UserId.reconstitute(TODO_FIXTURE_USER_ID),
        category.id,
      );
      const foreign = await context.categoryRepository.countTodos(
        UserId.reconstitute(TODO_FIXTURE_OTHER_USER_ID),
        category.id,
      );

      // Then
      expect({ own, foreign }).toEqual({
        own: { total: 1, completed: 1 },
        foreign: { total: 0, completed: 0 },
      });
    });
  });
}
