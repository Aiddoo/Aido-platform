import { Redis } from "ioredis";
import { GenericContainer, type StartedTestContainer, Wait } from "testcontainers";
import { vi } from "vitest";

import { PushDispatchId } from "#api/modules/notification/push-dispatches/domain/push-dispatch-id.vo";
import { RedisPushRateLimiterAdapter } from "#api/modules/notification/push-dispatches/infrastructure/adapters/redis-push-rate-limiter.adapter";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { TEST_CUID } from "#test/fixtures/identity/user-id.fixture";

const REDIS_PORT = 6379;

describe.each([
  { name: "Redis", image: "redis:7.4-alpine" },
  { name: "Valkey", image: "valkey/valkey:9.2.2-alpine" },
])("RedisPushRateLimiterAdapter — batch 발송 한도 정책 ($name 컨테이너)", ({ image }) => {
  let container: StartedTestContainer;
  let redis: Redis;

  beforeAll(async () => {
    container = await new GenericContainer(image)
      .withExposedPorts(REDIS_PORT)
      .withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/))
      .start();
    redis = new Redis({
      host: container.getHost(),
      port: container.getMappedPort(REDIS_PORT),
      maxRetriesPerRequest: 1,
    });
  }, 120_000);

  afterAll(async () => {
    await redis?.quit();
    await container?.stop();
  });

  beforeEach(async () => {
    await redis.flushdb();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // 스크립트가 받는 지금은 Date.now()라 Date만 가짜로 돌리고, 연결 타이머는 실제로 둔다
  function freezeAt(iso: string): void {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(iso));
  }

  it("사용자별로 허용·차단 결정을 요청 순서로 돌려주고 허용한 건만 예약한다", async () => {
    // Given
    freezeAt("2026-07-16T10:00:00.000Z");
    const limiter = new RedisPushRateLimiterAdapter(redis);
    const localDate = "2026-07-16";
    const users = [TEST_CUID.USER_1, TEST_CUID.USER_2, TEST_CUID.USER_3];
    await redis.hset(`push-engagement:${TEST_CUID.USER_2}:${localDate}`, "count", "2");

    // When
    const result = await limiter.reserveBatch(
      users.map((id, index) => ({
        userId: UserId.reconstitute(id),
        dispatchId: PushDispatchId.reconstitute(index + 1),
        engagementLocalDate: localDate,
      })),
    );

    // Then
    expect(result).toEqual(["reserved", "limited", "reserved"]);
    expect(await Promise.all(users.map((id) => redis.zcard(`push-rate:${id}`)))).toEqual([1, 0, 1]);
  });

  it("스크립트 실행에 실패해도 배치의 모든 요청에 허용 결과를 돌려준다", async () => {
    // Given
    const limiter = new RedisPushRateLimiterAdapter(redis);
    await redis.set(`push-rate:${TEST_CUID.USER_1}`, "wrong-type");

    // When
    const result = await limiter.reserveBatch([
      { userId: UserId.reconstitute(TEST_CUID.USER_1), dispatchId: PushDispatchId.reconstitute(1) },
      { userId: UserId.reconstitute(TEST_CUID.USER_2), dispatchId: PushDispatchId.reconstitute(2) },
    ]);

    // Then
    expect(result).toEqual(["reserved", "reserved"]);
  });

  it("참여 유도 제한에 걸리면 일반 푸시 quota를 소비하지 않는다", async () => {
    // Given
    freezeAt("2026-07-16T10:00:00.000Z");
    await redis.hset(
      `push-engagement:${TEST_CUID.USER_1}:2026-07-16`,
      "count",
      "2",
      "lastSentAt",
      "0",
    );
    const limiter = new RedisPushRateLimiterAdapter(redis);

    // When
    const result = await limiter.reserveBatch([
      {
        userId: UserId.reconstitute(TEST_CUID.USER_1),
        dispatchId: PushDispatchId.reconstitute(1),
        engagementLocalDate: "2026-07-16",
      },
    ]);

    // Then
    expect(result).toEqual(["limited"]);
    expect(await redis.zcard(`push-rate:${TEST_CUID.USER_1}`)).toBe(0);
  });

  it("같은 dispatch 예약은 재시도와 새 publication generation에서도 quota를 한 번만 소비한다", async () => {
    // Given
    freezeAt("2026-07-16T10:00:00.000Z");
    const limiter = new RedisPushRateLimiterAdapter(redis);
    const request = {
      userId: UserId.reconstitute(TEST_CUID.USER_1),
      engagementLocalDate: "2026-07-16",
      dispatchId: PushDispatchId.reconstitute(501),
    };

    // When
    await expect(limiter.reserveBatch([request])).resolves.toEqual(["reserved"]);
    await redis.script("FLUSH");
    await expect(limiter.reserveBatch([request])).resolves.toEqual(["reserved"]);
    await expect(
      limiter.reserveBatch([{ ...request, dispatchId: PushDispatchId.reconstitute(502) }]),
    ).resolves.toEqual(["limited"]);

    // Then
    expect(await redis.zcard(`push-rate:${TEST_CUID.USER_1}`)).toBe(1);
    expect(
      Number(await redis.hget(`push-engagement:${TEST_CUID.USER_1}:2026-07-16`, "count")),
    ).toBe(1);
  });

  it("단건 일반·engagement 단계도 같은 dispatch 예약을 각각 재사용한다", async () => {
    // Given
    freezeAt("2026-07-16T10:00:00.000Z");
    const limiter = new RedisPushRateLimiterAdapter(redis);
    const general = {
      userId: UserId.reconstitute(TEST_CUID.USER_1),
      dispatchId: PushDispatchId.reconstitute(601),
    };
    const engagement = { ...general, localDate: "2026-07-16" };

    // When
    await expect(limiter.reserveGeneral(general)).resolves.toBe("reserved");
    await expect(limiter.reserveEngagement(engagement)).resolves.toBe("reserved");
    await expect(limiter.reserveGeneral(general)).resolves.toBe("reserved");
    await expect(limiter.reserveEngagement(engagement)).resolves.toBe("reserved");

    // Then
    expect(await redis.zcard(`push-rate:${TEST_CUID.USER_1}`)).toBe(1);
    expect(
      Number(await redis.hget(`push-engagement:${TEST_CUID.USER_1}:2026-07-16`, "count")),
    ).toBe(1);
  });

  it("batch 예약 marker는 general key 만료와 현지 날짜 변경 뒤에도 같은 dispatch를 재사용한다", async () => {
    // Given
    freezeAt("2026-07-15T23:00:00.000Z");
    const limiter = new RedisPushRateLimiterAdapter(redis);
    const original = {
      userId: UserId.reconstitute(TEST_CUID.USER_1),
      engagementLocalDate: "2026-07-15",
      dispatchId: PushDispatchId.reconstitute(701),
    };
    await expect(limiter.reserveBatch([original])).resolves.toEqual(["reserved"]);

    // When
    vi.setSystemTime(Date.now() + 5 * 60 * 60 * 1000);
    await expect(
      limiter.reserveBatch([
        {
          ...original,
          engagementLocalDate: "2026-07-16",
          dispatchId: PushDispatchId.reconstitute(702),
        },
      ]),
    ).resolves.toEqual(["reserved"]);
    vi.setSystemTime(Date.now() + 4 * 60 * 60 * 1000);
    await expect(
      limiter.reserveBatch([
        {
          ...original,
          engagementLocalDate: "2026-07-16",
          dispatchId: PushDispatchId.reconstitute(703),
        },
      ]),
    ).resolves.toEqual(["reserved"]);

    // Then
    await expect(
      limiter.reserveBatch([{ ...original, engagementLocalDate: "2026-07-16" }]),
    ).resolves.toEqual(["reserved"]);
    await expect(
      limiter.reserveBatch([
        {
          ...original,
          engagementLocalDate: "2026-07-16",
          dispatchId: PushDispatchId.reconstitute(704),
        },
      ]),
    ).resolves.toEqual(["limited"]);
    expect(
      await redis.exists(`push-rate-reservation:general:${TEST_CUID.USER_1}:push-dispatch-701`),
    ).toBe(1);
    expect(
      await redis.exists(`push-rate-reservation:engagement:${TEST_CUID.USER_1}:push-dispatch-701`),
    ).toBe(1);
  });

  it("단건 general 예약 직후 crash한 재시도는 key 만료 뒤에도 quota를 다시 쓰지 않는다", async () => {
    // Given
    freezeAt("2026-07-15T23:00:00.000Z");
    const limiter = new RedisPushRateLimiterAdapter(redis);
    const reserved = {
      userId: UserId.reconstitute(TEST_CUID.USER_1),
      dispatchId: PushDispatchId.reconstitute(801),
    };
    await expect(limiter.reserveGeneral(reserved)).resolves.toBe("reserved");

    // When
    vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
    for (let index = 0; index < 15; index += 1) {
      await expect(
        limiter.reserveGeneral({
          userId: UserId.reconstitute(TEST_CUID.USER_1),
          dispatchId: PushDispatchId.reconstitute(900 + index),
        }),
      ).resolves.toBe("reserved");
    }

    // Then
    await expect(
      limiter.reserveGeneral({
        userId: UserId.reconstitute(TEST_CUID.USER_1),
        dispatchId: PushDispatchId.reconstitute(999),
      }),
    ).resolves.toBe("limited");
    await expect(limiter.reserveGeneral(reserved)).resolves.toBe("reserved");
    await expect(limiter.reserveEngagement({ ...reserved, localDate: "2026-07-16" })).resolves.toBe(
      "reserved",
    );
  });
});
