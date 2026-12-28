import { sql } from "drizzle-orm";
import { vi } from "vitest";

import type { TestDatabaseClient } from "./database-context.js";

// 다른 테스트의 잠금 대기와 섞이지 않게 현재 트랜잭션이 직접 막은 요청만 확인한다.
export async function waitForBlockedQuery(transaction: Pick<TestDatabaseClient, "select">) {
  await vi.waitFor(
    async () => {
      const waiting = await transaction
        .select({ pid: sql<number>`pid` })
        .from(sql`pg_locks`)
        .where(sql`not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`)
        .limit(1);
      expect(waiting).toHaveLength(1);
    },
    { timeout: 3000, interval: 10 },
  );
}
