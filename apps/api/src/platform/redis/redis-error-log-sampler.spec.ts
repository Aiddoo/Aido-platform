import { vi, type Mock } from "vitest";

import { RedisErrorLogSampler } from "./redis-error-log-sampler.js";

describe("RedisErrorLogSampler — Redis 에러 로그 샘플러", () => {
  let warn: Mock;

  beforeEach(() => {
    vi.useFakeTimers();
    warn = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("첫 에러는 즉시 warn 로그를 남긴다", () => {
    // Given
    const sampler = new RedisErrorLogSampler({ warn }, 30_000);

    // When
    sampler.warn("GET", new Error("Connection is closed."));

    // Then
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith({
      event: "redis.operation.failed",
      operation: "GET",
      errorType: "Error",
      suppressed: 0,
    });
  });

  it("윈도우 내 반복 에러는 억제한다 (로그 1회만)", () => {
    // Given
    const sampler = new RedisErrorLogSampler({ warn }, 30_000);

    // When
    for (let i = 0; i < 100; i++) {
      sampler.warn("GET", new Error("boom"));
    }

    // Then
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("윈도우가 지나면 억제된 개수와 함께 다시 로그를 남긴다", () => {
    // Given
    const sampler = new RedisErrorLogSampler({ warn }, 30_000);
    for (let i = 0; i < 5; i++) {
      sampler.warn("GET", new Error("boom"));
    }

    // When

    vi.advanceTimersByTime(30_000);
    sampler.warn("SET", new Error("still down"));

    // Then
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenLastCalledWith(
      expect.objectContaining({ operation: "SET", suppressed: 4 }),
    );
  });

  it("오류 원문 대신 오류 종류와 네트워크 코드만 남긴다", () => {
    // Given
    const sampler = new RedisErrorLogSampler({ warn }, 30_000);
    const refused = Object.assign(new Error("connect ECONNREFUSED 10.0.0.1:6379"), {
      code: "ECONNREFUSED",
    });

    // When
    sampler.warn("DEL", refused);

    // Then
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ errorType: "Error", networkCode: "ECONNREFUSED" }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain("10.0.0.1");
  });
});
