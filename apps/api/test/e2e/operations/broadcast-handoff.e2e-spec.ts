import { ErrorCode } from "@aido/api/errors";
import request from "supertest";

import { BROADCAST_FAN_OUT_QUEUE } from "#api/modules/operations/broadcast-campaigns/infrastructure/jobs/broadcast-fan-out.queue";
import { jobConfig } from "#api/platform/config/job.config";
import { JobQueuePort } from "#api/shared/application/ports/job-queue.port";
import type { InMemoryJobQueue } from "#test/doubles/platform/in-memory-job-queue";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";

describe("워커 교체 중 관리자 발송", () => {
  let context: E2eTestContext;

  beforeAll(async () => {
    context = await createE2eApp({
      customizeBuilder: (builder) =>
        builder
          .overrideProvider(jobConfig.KEY)
          .useValue(jobConfig.parse({ JOB_WORKER_HANDOFF: "true" })),
    });
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(context);
  });

  it("이전 워커가 광고 목적을 잃을 수 있는 세 요청은 접수하지 않고 기존 공지는 받는다", async () => {
    // Given
    const admin = await context.helpers.createAdminUser("handoff@example.com", "Test1234!");
    const queue = context.module.get<typeof JobQueuePort, InMemoryJobQueue>(JobQueuePort);
    queue.clear();
    const submit = (path: string, body: object) =>
      request(context.app.getHttpServer())
        .post(path)
        .set("Authorization", `Bearer ${admin.accessToken}`)
        .send(body);
    const notice = { title: "점검 공지", body: "점검 시간을 확인하세요." };
    const promotion = {
      title: "혜택",
      body: "지금 확인하세요.",
      purpose: "ENGAGEMENT",
      force: true,
    };

    // When
    const broadcast = await submit("/v1/admin/notifications/broadcast", promotion);
    const targeted = await submit("/v1/admin/notifications/targeted", {
      ...promotion,
      userIds: [admin.userId],
    });
    const campaign = await submit("/v2/admin/notifications/broadcasts", {
      ...promotion,
      requestId: "0f8b8a52-5b0e-4f39-9f8b-6f3b3c1f2a10",
    });
    const accepted = await submit("/v1/admin/notifications/broadcast", notice);

    // Then
    for (const response of [broadcast, targeted, campaign]) {
      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe(ErrorCode.ADMIN_1406);
    }
    expect(accepted.status).toBe(201);
    expect(queue.jobsIn(BROADCAST_FAN_OUT_QUEUE)).toHaveLength(1);
    const database = context.testDatabase.getClient();
    expect(
      await database.query.notification.findFirst({ where: { type: "ADMIN_TARGETED" } }),
    ).toBeUndefined();
  });
});
