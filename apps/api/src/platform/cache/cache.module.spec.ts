import { ConfigModule, registerAs } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { z } from "zod";

import { cacheConfig } from "../config/cache.config.js";
import { CacheStorePort } from "./cache-store.port.js";
import { CacheModule } from "./cache.module.js";

describe("CacheModule", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("프로세스 안 저장소는 설정한 항목 수 상한과 기본 TTL을 따른다", async () => {
    // Given
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            registerAs(cacheConfig.namespace, () =>
              cacheConfig.parse({
                CACHE_TYPE: "memory",
                CACHE_DEFAULT_TTL_MS: 5000,
                CACHE_MAX_ITEMS: 2,
              }),
            ),
          ],
        }),
        CacheModule.forRoot(),
      ],
    }).compile();
    const cache = module.get(CacheStorePort);

    // When
    await cache.set("a", 1);
    await cache.set("b", 2);
    await cache.set("c", 3);

    // Then
    expect(await cache.mget(["a", "b", "c"], z.number())).toEqual([undefined, 2, 3]);
    vi.advanceTimersByTime(5000);
    expect(await cache.has("c")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(await cache.has("c")).toBe(false);
    await module.close();
  });
});
