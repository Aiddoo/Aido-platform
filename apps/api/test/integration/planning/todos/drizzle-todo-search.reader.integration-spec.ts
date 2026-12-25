import type { TodoSearchSort } from "@aido/api/vocabulary";
import { eq } from "drizzle-orm";
import { omit } from "es-toolkit";

import { TodoSearchTerm } from "#api/modules/planning/todos/domain/todo-search-term.vo";
import { DrizzleTodoSearchReader } from "#api/modules/planning/todos/infrastructure/persistence/drizzle-todo-search.reader";
import {
  todo,
  todoCategory,
  todoSeries,
  user as userTable,
} from "#api/platform/database/schema/index";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { createUserRowFixture } from "#test/fixtures/identity/user-row.fixture";
import {
  createTodoCategoryRowFixture,
  createTodoRowFixture,
} from "#test/fixtures/planning/todo-row.fixture";
import { nowInstant } from "#test/fixtures/platform/clock.fixture";
import { createDatabaseTransactionFixture, createTestClient } from "#test/setup/database-context";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

const TODAY = Temporal.PlainDate.from("2026-11-10");

interface Owner {
  readonly userId: string;
  readonly categoryId: number;
}

describe("할 일 검색 Reader (실제 PostgreSQL)", () => {
  const database = new TestDatabase({
    createClient: (connectionUri) => createTestClient(connectionUri),
  });
  let client: TestDatabaseClient;
  let reader: DrizzleTodoSearchReader;
  let owner: Owner;

  beforeAll(async () => {
    client = await database.start();
    reader = new DrizzleTodoSearchReader(createDatabaseTransactionFixture(client).transactionHost);
  }, 60_000);

  beforeEach(async () => {
    await database.cleanup();
    owner = await seedOwner("SEARCH01");
  });

  afterAll(async () => {
    await database.stop();
  });

  async function seedOwner(userTag: string): Promise<Owner> {
    const row = createUserRowFixture({
      id: createEntityId(),
      email: `${userTag.toLowerCase()}@example.com`,
      userTag,
    });
    await client.insert(userTable).values(row);
    const [category] = await client
      .insert(todoCategory)
      .values(omit(createTodoCategoryRowFixture({ userId: row.id }), ["id"]))
      .returning({ id: todoCategory.id });
    if (category == null) {
      throw new Error("카테고리 fixture 누락");
    }
    return { userId: row.id, categoryId: category.id };
  }

  async function seedTodo(
    title: string,
    overrides: Partial<typeof todo.$inferInsert> = {},
  ): Promise<number> {
    const [row] = await client
      .insert(todo)
      .values({
        ...omit(createTodoRowFixture({ ...owner, title, startDate: TODAY }), ["id"]),
        ...overrides,
      })
      .returning({ id: todo.id });
    if (row == null) {
      throw new Error("할 일 fixture 누락");
    }
    return row.id;
  }

  async function seedSeries(id: string, originSeriesId = id): Promise<void> {
    await client.insert(todoSeries).values({
      id,
      originSeriesId,
      ...owner,
      title: "물 마시기",
      timezone: "Asia/Seoul",
      repeatFrequency: "DAILY",
      startDate: TODAY,
      updatedAt: nowInstant(),
    });
  }

  function seedOccurrence(seriesId: string, date: string, title = "물 마시기"): Promise<number> {
    const day = Temporal.PlainDate.from(date);
    return seedTodo(title, { seriesId, startDate: day, occurrenceDate: day });
  }

  async function search(
    term: string,
    page: {
      readonly cursor?: number;
      readonly limit?: number;
      readonly sort?: TodoSearchSort;
    } = {},
  ): Promise<number[]> {
    const found = await reader.search({
      userId: UserId.reconstitute(owner.userId),
      term: TodoSearchTerm.create(term),
      today: TODAY,
      sort: page.sort ?? "LATEST",
      cursor: page.cursor,
      limit: page.limit ?? 50,
    });
    return found.map((todoId) => todoId.value);
  }

  async function searchAllPages(
    term: string,
    limit: number,
    sort: TodoSearchSort = "LATEST",
  ): Promise<number[]> {
    const collected: number[] = [];
    let cursor: number | undefined;
    for (;;) {
      const ids = await search(term, { cursor, limit, sort });
      if (ids.length === 0) {
        return collected;
      }
      collected.push(...ids);
      cursor = ids.at(-1);
    }
  }

  it("본인 할 일만 대소문자를 가리지 않고 최근 id부터 찾는다", async () => {
    // Given
    const first = await seedTodo("Weekly Report 쓰기");
    await seedTodo("장보기");
    const second = await seedTodo("report 보내기", { completed: true });
    const other = await seedOwner("SEARCH02");
    await seedTodo("남의 report", { ...other, visibility: "PUBLIC" });

    // When
    const found = await search("REPORT");

    // Then
    expect(found).toEqual([second, first]);
  });

  it("%와 _와 역슬래시는 글자 그대로 찾는다", async () => {
    // Given
    const percent = await seedTodo("진척 100% 만들기");
    const underscore = await seedTodo("snake_case 정리");
    const backslash = await seedTodo("C:\\temp 비우기");
    await seedTodo("진척 1000 만들기");

    // When
    const found = [await search("100%"), await search("_"), await search("\\")];

    // Then
    expect(found).toEqual([[percent], [underscore], [backslash]]);
  });

  it("반복 하나는 오늘 이후 가장 가까운 회차 한 줄이고 오늘 회차도 센다", async () => {
    // Given
    await seedSeries("daily");
    await seedOccurrence("daily", "2026-11-09");
    const todayOccurrence = await seedOccurrence("daily", "2026-11-10");
    await seedOccurrence("daily", "2026-11-11");
    const single = await seedTodo("물 마시기 기록");

    // When
    const found = await search("물");

    // Then
    expect(found).toEqual([single, todayOccurrence]);
  });

  it("오늘 이후 회차가 없으면 가장 최근 회차를 준다", async () => {
    // Given
    await seedSeries("ended");
    await seedOccurrence("ended", "2026-10-01");
    const latest = await seedOccurrence("ended", "2026-10-20");
    await seedOccurrence("ended", "2026-10-10");

    // When
    const found = await search("물");

    // Then
    expect(found).toEqual([latest]);
  });

  it("검색어에 맞는 회차 가운데서만 고른다", async () => {
    // Given
    await seedSeries("renamed");
    await seedOccurrence("renamed", "2026-11-10");
    const renamed = await seedOccurrence("renamed", "2026-11-13", "약 먹기");

    // When
    const found = await search("약");

    // Then
    expect(found).toEqual([renamed]);
  });

  it("이후 수정으로 나뉜 반복은 한 줄이고 규칙 행이 없는 옛 묶음도 한 줄이다", async () => {
    // Given
    await seedSeries("origin");
    await seedSeries("following", "origin");
    await seedOccurrence("origin", "2026-11-09");
    const next = await seedOccurrence("following", "2026-11-12");
    await seedOccurrence("orphan", "2026-11-01");
    const orphan = await seedOccurrence("orphan", "2026-11-02");

    // When
    const found = await search("물");

    // Then
    expect(found).toEqual([orphan, next]);
  });

  it("쪽을 넘겨도 한 번에 읽은 결과와 같고 같은 반복이 다른 회차로 다시 나오지 않는다", async () => {
    // Given
    // 회차 id가 단일 할 일 사이에 흩어지게 번갈아 넣는다
    await seedSeries("scattered-a");
    await seedSeries("scattered-b");
    const dates = [
      ["2026-11-15", "2026-11-04"],
      ["2026-11-05", "2026-11-09"],
      ["2026-11-10", "2026-11-01"],
      ["2026-11-20", "2026-11-08"],
    ] as const;
    for (const [upcoming, past] of dates) {
      await seedOccurrence("scattered-a", upcoming);
      await seedTodo("물 주기");
      await seedOccurrence("scattered-b", past);
      await seedTodo("물병 씻기");
    }

    // When
    const all = await search("물");
    const paged = await searchAllPages("물", 2);

    // Then
    expect(all).toHaveLength(10);
    expect(paged).toEqual(all);
  });

  describe("SCHEDULED_DATE 순서", () => {
    const sort = "SCHEDULED_DATE";

    it("시작일이 늦은 것부터 주고 같은 날은 최근 id부터 준다", async () => {
      // Given
      const early = await seedTodo("회의", { startDate: Temporal.PlainDate.from("2026-11-02") });
      const late = await seedTodo("회의", { startDate: Temporal.PlainDate.from("2026-12-01") });
      const sameDayFirst = await seedTodo("회의");
      const sameDaySecond = await seedTodo("회의");

      // When
      const found = await search("회의", { sort });

      // Then
      expect(found).toEqual([late, sameDaySecond, sameDayFirst, early]);
    });

    it.each([1, 2, 3])(
      "같은 날이 여럿이고 반복이 섞여도 %i개씩 넘기면 겹치거나 빠지는 줄이 없다",
      async (limit) => {
        // Given
        await seedSeries("daily");
        for (const date of ["2026-11-09", "2026-11-10", "2026-11-11"]) {
          await seedOccurrence("daily", date);
          await seedTodo("물 주기");
          await seedTodo("물병 씻기", { startDate: Temporal.PlainDate.from("2026-11-12") });
        }

        // When
        const all = await search("물", { sort });
        const paged = await searchAllPages("물", limit, sort);

        // Then
        expect(all).toHaveLength(7);
        expect(paged).toEqual(all);
      },
    );

    it("커서가 남의 할 일이거나 지운 할 일이면 빈 목록이다", async () => {
      // Given
      await seedTodo("회의");
      const other = await seedOwner("SEARCH02");
      const othersTodo = await seedTodo("회의", other);
      const deleted = await seedTodo("회의");
      await client.delete(todo).where(eq(todo.id, deleted));

      // When
      const pages = [
        await search("회의", { sort, cursor: othersTodo }),
        await search("회의", { sort, cursor: deleted }),
      ];

      // Then
      expect(pages).toEqual([[], []]);
    });
  });
});
