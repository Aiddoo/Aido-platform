import type { UsageKey } from "#api/platform/metering/usage-meter.port";
import { InMemoryUsageMeterAdapter } from "#test/doubles/platform/in-memory-usage-meter.adapter";

export class StubAiSpendMeter extends InMemoryUsageMeterAdapter {
  failNextReadFor: string | null = null;

  override async read(keys: readonly UsageKey[]): Promise<readonly number[]> {
    if (keys.some((key) => key.subject === this.failNextReadFor)) {
      this.failNextReadFor = null;
      throw new Error("비용 조회 실패");
    }
    return super.read(keys);
  }
}
