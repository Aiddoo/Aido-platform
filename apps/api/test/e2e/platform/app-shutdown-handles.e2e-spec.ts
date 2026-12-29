import { setTimeout as sleep } from "node:timers/promises";

import request from "supertest";

import { PgBossJobQueueAdapter } from "#api/platform/jobs/pg-boss-job-queue.adapter";
import { createE2eApp, destroyE2eApp } from "#test/e2e/helpers/e2e-app-factory";
import { preparePgBossSchema, useRealJobQueue } from "#test/e2e/helpers/real-job-queue";

// Vitest fork worker의 stdin·stdout·stderr·IPC 파이프다. 앱과 무관하게 처음부터 열려 있다
const STDIO_RESOURCES = new Set(["PipeWrap", "TTYWrap"]);
// app.close()가 끝난 뒤에도 HTTP keep-alive 소켓과 server handle은 다음 tick들에 닫힌다(측정 50ms 안팎)
const SETTLE_DEADLINE_MS = 1000;

function nonStdioResources(): string[] {
  return process.getActiveResourcesInfo().filter((resource) => !STDIO_RESOURCES.has(resource));
}

async function waitForResourcesToSettle(): Promise<string[]> {
  const deadline = Date.now() + SETTLE_DEADLINE_MS;
  let remaining = nonStdioResources();
  while (remaining.length > 0 && Date.now() < deadline) {
    await sleep(50);
    remaining = nonStdioResources();
  }
  return remaining;
}

it("실제 작업 큐로 띄운 앱을 닫으면 앱이 만든 타이머·소켓·풀이 하나도 남지 않는다", async () => {
  // Given
  await preparePgBossSchema();
  const testContext = await createE2eApp({ customizeBuilder: useRealJobQueue });
  const user = await testContext.helpers.createVerifiedUser(
    "shutdown-handles@example.com",
    "Test1234!",
  );
  const categoryId = await testContext.helpers.getDefaultCategoryId(user.accessToken);
  await request(testContext.app.getHttpServer())
    .post("/v1/todos")
    .set("Authorization", `Bearer ${user.accessToken}`)
    .set("X-Timezone", "Asia/Seoul")
    .send({ title: "종료 확인", categoryId, startDate: "2026-11-10" })
    .expect(201);
  await request(testContext.app.getHttpServer())
    .get("/v1/todos")
    .set("Authorization", `Bearer ${user.accessToken}`)
    .set("X-Timezone", "Asia/Seoul")
    .expect(200);
  expect(nonStdioResources()).toContain("Timeout");
  const queue = testContext.app.get(PgBossJobQueueAdapter);
  const runningPool = queue.takePoolStats();

  // When
  await destroyE2eApp(testContext);

  // Then
  expect(runningPool).toMatchObject({ max: expect.any(Number), workerSlots: expect.any(Number) });
  expect(queue.takePoolStats()).toBeNull();
  expect(await waitForResourcesToSettle()).toEqual([]);
});
