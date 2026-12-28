import { jobConfig } from "../job.config.js";
import { jobSchema } from "./job.schema.js";

describe("jobSchema — 작업 런타임 설정", () => {
  it("미설정 시 worker를 켜고 pg-boss 스키마·종료 대기·풀 기본값을 쓴다", () => {
    // When
    const config = jobSchema.parse({});

    // Then
    expect(config).toEqual({
      JOB_SCHEMA: "pgboss",
      JOB_SHUTDOWN_TIMEOUT_MS: 90_000,
      JOB_WORKER_ENABLED: true,
      JOB_WORKER_HANDOFF: false,
      JOB_POOL_MAX: 3,
      JOB_LISTEN_NOTIFY_ENABLED: false,
    });
  });

  it("슬롯 전환 중에는 worker 기본값이 켜져 있어도 큐를 소비하지 않는다", () => {
    // Given
    const env = { JOB_WORKER_HANDOFF: "true" };

    // When
    const config = jobConfig.parse(env);

    // Then
    expect(config).toMatchObject({ workerEnabled: false, workerHandoff: true });
    expect(jobConfig.parse({ JOB_WORKER_ENABLED: "false" })).toMatchObject({
      workerEnabled: false,
      workerHandoff: false,
    });
  });

  it("worker를 끄고 풀 크기를 줄인 값을 읽는다", () => {
    // When
    const config = jobSchema.parse({ JOB_WORKER_ENABLED: "false", JOB_POOL_MAX: "1" });

    // Then
    expect(config).toMatchObject({ JOB_WORKER_ENABLED: false, JOB_POOL_MAX: 1 });
  });

  it("명시적으로 켠 환경에서만 작업 등록 신호를 쓴다", () => {
    // Given
    const input = { JOB_LISTEN_NOTIFY_ENABLED: "true" };

    // When
    const config = jobSchema.parse(input);

    // Then
    expect(config.JOB_LISTEN_NOTIFY_ENABLED).toBe(true);
  });

  it("배포 env에 남은 이전 backend 선택·폴링 값은 무시한다", () => {
    // When
    const config = jobSchema.parse({
      JOB_BACKEND: "postgres",
      JOB_REDIS_DRAIN_ENABLED: "false",
      JOB_POLLING_INTERVAL_SECONDS: "2",
    });

    // Then
    expect(config).not.toHaveProperty("JOB_BACKEND");
    expect(config).not.toHaveProperty("JOB_REDIS_DRAIN_ENABLED");
    expect(config).not.toHaveProperty("JOB_POLLING_INTERVAL_SECONDS");
  });
});
