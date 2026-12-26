import { resolve } from "node:path";

import { resolveTestWorkers } from "@aido/test-config/test-workers";
import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

import { resolveTestDatabaseWorkerCount } from "./test/setup/test-database-workers.js";

const packageApiSource = resolve(import.meta.dirname, "../../packages/api/src");
const setupFiles = ["./test/setup/vitest.setup"];
const databaseProject = {
  globalSetup: "./test/setup/global-setup",
  setupFiles: ["./test/setup-env", ...setupFiles],
  // 트랜잭션 커넥션에 쿼리를 동시에 보내면 pg가 deprecation으로 알리고 pg@9부터 실패하므로 지금 실패로 잡는다
  execArgv: ["--throw-deprecation"],
  fileParallelism: true,
  maxWorkers: resolveTestDatabaseWorkerCount(),
  sequence: { shuffle: true },
};

export default defineConfig({
  plugins: [
    swc.vite({
      jsc: {
        parser: { syntax: "typescript", decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
        target: "es2024",
      },
      module: { type: "es6" },
    }),
  ],
  resolve: {
    // package exports의 subpath만 src로 바꾼다. 정확히 일치하는 정규식이라 없는 경로는 해석에 실패한다
    alias: [
      { find: "#api", replacement: resolve(import.meta.dirname, "src") },
      { find: "#test", replacement: resolve(import.meta.dirname, "test") },
      {
        find: /^@aido\/api\/(common|errors|vocabulary)$/,
        replacement: `${packageApiSource}/$1/index.ts`,
      },
      {
        find: /^@aido\/api\/contracts\/([^/]+\/v\d+)$/,
        replacement: `${packageApiSource}/contracts/$1/index.ts`,
      },
    ],
  },
  test: {
    globals: true,
    environment: "node",
    // CI가 아닌 곳에서도 남은 `.only`를 실패로 본다
    allowOnly: false,
    // 운영 process(Docker ENV TZ=UTC)와 같은 시간대로 돌려 개발 기기 시간대에 따라 결과가 달라지지 않게 한다
    env: { TZ: "UTC" },
    clearMocks: true,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    testTimeout: 60_000,
    hookTimeout: 60_000,
    coverage: {
      provider: "v8",
      reportsDirectory: "./coverage",
      reporter: ["text", "lcov", "html", "json-summary"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.spec.ts", "src/generated/**", "src/**/*.d.ts"],
    },
    projects: [
      {
        extends: true,
        test: {
          ...databaseProject,
          name: "performance",
          fileParallelism: false,
          maxWorkers: 1,
          include: ["test/performance/**/*.performance-spec.ts"],
          testTimeout: 180_000,
          // 메모리 소크가 global.gc()로 쓰레기를 치운 뒤 잰다. 시작 때만 쓴 bytecode가 소크 중에 비워져(약 10MB)
          // 실제 증가를 가리지 않도록 bytecode flushing을 끈다
          execArgv: ["--expose-gc", "--no-flush-bytecode"],
        },
      },
      {
        extends: true,
        test: {
          name: "unit",
          include: [
            "src/**/*.spec.ts",
            "test/setup/**/*.spec.ts",
            "test/architecture/**/*.spec.ts",
          ],
          setupFiles,
          maxWorkers: resolveTestWorkers(process.env),
        },
      },
      {
        extends: true,
        test: {
          ...databaseProject,
          name: "integration",
          include: ["test/integration/**/*.integration-spec.ts"],
        },
      },
      {
        extends: true,
        test: {
          ...databaseProject,
          name: "e2e",
          include: ["test/e2e/**/*.e2e-spec.ts"],
        },
      },
    ],
  },
});
