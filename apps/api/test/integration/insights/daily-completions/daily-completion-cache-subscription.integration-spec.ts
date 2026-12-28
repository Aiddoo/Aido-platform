import request from "supertest";

import { DailyCompletionCachePort } from "#api/modules/insights/daily-completions/application/ports/daily-completion-cache.port";
import {
  DomainEventPublisherPort,
  type PublishedDomainEvent,
} from "#api/shared/application/ports/domain-event-publisher.port";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { toIsoString } from "#api/shared/domain/time/instant";
import { CountingDailyCompletionCache } from "#test/doubles/insights/counting-daily-completion-cache";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";
import {
  DAILY_COMPLETION_FIXTURE_FRIEND_ID,
  DAILY_COMPLETION_FIXTURE_NOW,
  DAILY_COMPLETION_FIXTURE_USER_ID,
} from "#test/fixtures/insights/daily-completion.fixture";

function planningFact(
  eventName: string,
  eventId: string,
  payload: Record<string, unknown>,
): PublishedDomainEvent {
  return {
    eventName,
    eventId,
    occurredAt: DAILY_COMPLETION_FIXTURE_NOW,
    toPayload: () => ({ ...payload, occurredAt: toIsoString(DAILY_COMPLETION_FIXTURE_NOW) }),
  };
}

describe("일간 완료 캐시의 커밋 뒤 구독 (실제 앱·PostgreSQL)", () => {
  let context: E2eTestContext;
  let cache: CountingDailyCompletionCache;

  beforeAll(async () => {
    context = await createE2eApp({
      customizeBuilder: (builder) =>
        builder.overrideProvider(DailyCompletionCachePort).useClass(CountingDailyCompletionCache),
    });
    const resolved = context.module.get(DailyCompletionCachePort);
    if (!(resolved instanceof CountingDailyCompletionCache)) {
      throw new Error("일간 완료 캐시를 세는 double로 바꾸지 못했습니다.");
    }
    cache = resolved;
  }, 60_000);

  beforeEach(async () => {
    await context.reset();
    cache.invalidatedUserIds.length = 0;
  });

  afterAll(async () => {
    await destroyE2eApp(context);
  });

  it("할 일 완료를 커밋하면 그 사용자의 캐시를 한 번만 지운다", async () => {
    // Given
    const user = await context.helpers.createVerifiedUser("cache-once@example.com", "Password1!");
    const categoryId = await context.helpers.getDefaultCategoryId(user.accessToken);
    const created = await request(context.app.getHttpServer())
      .post("/v1/todos")
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ title: "산책", startDate: "2026-11-10", categoryId })
      .expect(201);
    cache.invalidatedUserIds.length = 0;

    // When
    await request(context.app.getHttpServer())
      .patch(`/v1/todos/${created.body.data.todo.id}/complete`)
      .set("Authorization", `Bearer ${user.accessToken}`)
      .send({ completed: true })
      .expect(200);

    // Then
    expect(cache.invalidatedUserIds).toEqual([user.userId]);
  });

  it("할 일·회차·카테고리를 함께 바꾸면 커밋 뒤 사용자별로 한 번만 지운다", async () => {
    // Given
    const unitOfWork = context.module.get(UnitOfWorkPort);
    const publisher = context.module.get(DomainEventPublisherPort);
    const userId = DAILY_COMPLETION_FIXTURE_USER_ID;
    const otherId = DAILY_COMPLETION_FIXTURE_FRIEND_ID;

    // When
    await unitOfWork.run(async () => {
      await publisher.publish([
        planningFact("planning.todo.updated", "event-1", { todoId: 1, userId }),
        planningFact("planning.todo-series.occurrences-changed", "event-2", {
          seriesId: "series-1",
          userId,
        }),
        planningFact("planning.todo-category.updated", "event-3", { categoryId: 1, userId }),
        planningFact("planning.todo.updated", "event-4", { todoId: 2, userId: otherId }),
      ]);
    });

    // Then
    expect(cache.invalidatedUserIds).toEqual([userId, otherId]);
  });

  it("완료 이벤트 발행 뒤 트랜잭션이 롤백되면 캐시를 지우지 않는다", async () => {
    // Given
    const unitOfWork = context.module.get(UnitOfWorkPort);
    const publisher = context.module.get(DomainEventPublisherPort);
    const completed = planningFact("planning.todo.completed", "event-rollback", {
      todoId: 1,
      userId: DAILY_COMPLETION_FIXTURE_USER_ID,
    });
    const rollback = new Error("rollback");

    // When
    const execution = unitOfWork.run(async () => {
      await publisher.publish([completed]);
      throw rollback;
    });

    // Then
    await expect(execution).rejects.toBe(rollback);
    expect(cache.invalidatedUserIds).toEqual([]);
  });
});
