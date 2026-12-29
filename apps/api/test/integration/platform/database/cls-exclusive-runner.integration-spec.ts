import { databaseConfig } from "#api/platform/config/database.config";
import { ClsExclusiveRunner } from "#api/platform/database/cls-exclusive-runner";
import { createDatabase } from "#api/platform/database/database.client";
import { PostgresMutationLockAdapter } from "#api/platform/database/postgres-mutation-lock.adapter";
import { createPostgresPool } from "#api/platform/database/postgres-pool";
import { currentJobSignal, withJobSignal } from "#api/shared/application/job-cancellation";
import { createEntityId } from "#api/shared/domain/model/entity-id";
import { createTransactionHost } from "#test/setup/database-context";
import { assertManagedTestDatabaseEnvironment } from "#test/setup/managed-test-database";

describe("ClsExclusiveRunner", () => {
  it.each(["실패", "취소"])(
    "작업 %s 뒤 두 연결과 잠금을 반납해 다음 회차를 실행한다",
    async (outcome) => {
      // Given
      const { connectionUri } = assertManagedTestDatabaseEnvironment(process.env);
      const pool = createPostgresPool({
        ...databaseConfig.parse({ DATABASE_URL: connectionUri }),
        poolMax: 2,
      });
      const host = createTransactionHost(createDatabase(pool));
      const runner = new ClsExclusiveRunner(host, new PostgresMutationLockAdapter(host));
      const key = `exclusive:${createEntityId()}`;
      const controller = new AbortController();
      const reason = new Error(outcome);
      const attempts: string[] = [];
      try {
        // When
        const running = withJobSignal(controller.signal, () =>
          runner.run(key, async () => {
            const competing = await runner.run(key, async () => "unexpected");
            attempts.push(competing.status);
            if (outcome === "취소") {
              controller.abort(reason);
              currentJobSignal()?.throwIfAborted();
              return;
            }
            throw reason;
          }),
        );
        const failure = await running.catch((error: unknown) => error);
        const next = await runner.run(key, async () => "recovered");

        // Then
        expect(attempts).toEqual(["held"]);
        expect(failure).toBe(reason);
        expect(next).toEqual({ status: "ran", value: "recovered" });
        expect(pool.idleCount).toBe(2);
        expect(pool.waitingCount).toBe(0);
      } finally {
        await pool.end();
      }
    },
  );
});
