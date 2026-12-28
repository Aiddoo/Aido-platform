import { HttpClient } from "@nestjs/http-client";

import { FakeTimerClock } from "#test/doubles/platform/fake-timer-clock";
import { InspectableCacheStore } from "#test/doubles/platform/inspectable-cache-store";
import {
  type HttpResponseStep,
  jsonResponse,
  networkFailure,
  StubHttpFetch,
} from "#test/doubles/platform/stub-http-fetch";
import { createWeatherOutbound } from "#test/doubles/weather/weather-outbound";
import { suppressLogger } from "#test/setup/suppress-logger";

import { Coordinate } from "../../../shared/domain/coordinate.vo.js";
import { GeoCell } from "../../../shared/domain/geo-cell.vo.js";
import { WeatherReportCacheKey } from "../cache/weather-report.keyspace.js";
import { AirkoreaAirQualityAdapter } from "./airkorea-air-quality.adapter.js";
import { AirkoreaRequestError } from "./airkorea.errors.js";

const CELL = GeoCell.create(Coordinate.create(37.5665, 126.978));
const STATION_KEY = WeatherReportCacheKey.airKoreaStation(CELL.key);
const DAY_MS = 24 * 60 * 60_000;

const stationList = (stationName: string) =>
  jsonResponse({ response: { header: { resultCode: "00" }, body: { items: [{ stationName }] } } });

const measurement = (pm10Value: string, pm25Value: string) =>
  jsonResponse({
    response: { header: { resultCode: "00" }, body: { items: [{ pm10Value, pm25Value }] } },
  });

const emptyMeasurement = jsonResponse({
  response: { header: { resultCode: "00" }, body: { items: [] } },
});

function toOperation(request: Request): string {
  return new URL(request.url).pathname.split("/").at(-1) ?? "";
}

describe("AirkoreaAirQualityAdapter — 측정소 캐시와 측정값 없음·실패 구분", () => {
  let memory: InspectableCacheStore;
  let config: { kmaApiKey: string | undefined; weatherKit: null };

  beforeEach(() => {
    suppressLogger();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Temporal.Instant.from("2026-11-02T06:20:00Z").epochMilliseconds);
    memory = new InspectableCacheStore({ defaultTtlMs: 60_000, maxItems: 100 });
    config = { kmaApiKey: "test-api-key", weatherKit: null };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function createAdapter(responses: readonly HttpResponseStep[]) {
    const stub = new StubHttpFetch(responses);
    const adapter = new AirkoreaAirQualityAdapter(
      config,
      new HttpClient({ retry: false, throwOnHttpError: false, fetch: stub.fetch }),
      createWeatherOutbound(new FakeTimerClock()).policies,
      memory,
    );
    return { adapter, requests: stub.requests };
  }

  it("칸 중심의 가까운 측정소를 찾아 PM10·PM2.5를 돌려준다", async () => {
    // Given
    const { adapter, requests } = createAdapter([stationList("종로구"), measurement("45", "23")]);

    // When
    const result = await adapter.findAirQuality(CELL);

    // Then
    expect(result).toEqual({ pm10: 45, pm25: 23 });
    const paths = requests.map(toOperation);
    expect(paths).toEqual(["getNearbyMsrstnList", "getMsrstnAcctoRltmMesureDnsty"]);
  });

  it("측정소를 칸마다 30일 기억해 다음 조회는 측정값 호출 한 번만 보낸다", async () => {
    // Given
    const { adapter, requests } = createAdapter([
      stationList("종로구"),
      measurement("45", "23"),
      measurement("50", "25"),
    ]);
    await adapter.findAirQuality(CELL);

    // When
    const second = await adapter.findAirQuality(CELL);

    // Then
    expect(second).toEqual({ pm10: 50, pm25: 25 });
    const paths = requests.map(toOperation);
    expect(paths).toHaveLength(3);
    expect(paths[2]).toBe("getMsrstnAcctoRltmMesureDnsty");
    expect(await memory.ttl(STATION_KEY)).toBe(30 * DAY_MS);
  });

  it("측정소가 측정값을 주지 않으면 null이고 기억한 측정소를 지워 다음에 다시 찾는다", async () => {
    // Given
    const { adapter } = createAdapter([stationList("폐쇄된측정소"), emptyMeasurement]);

    // When
    const result = await adapter.findAirQuality(CELL);

    // Then
    expect(result).toBeNull();
    expect(await memory.has(STATION_KEY)).toBe(false);
  });

  it("측정값 없음 결과 코드(03)는 실패가 아닌 null이다", async () => {
    // Given
    const { adapter } = createAdapter([
      stationList("종로구"),
      jsonResponse({ response: { header: { resultCode: "03" } } }),
    ]);

    // When
    const result = await adapter.findAirQuality(CELL);

    // Then
    expect(result).toBeNull();
  });

  it('측정값이 "-"이면 그 값만 null이다', async () => {
    // Given
    const { adapter } = createAdapter([stationList("종로구"), measurement("-", "-")]);

    // When
    const result = await adapter.findAirQuality(CELL);

    // Then
    expect(result).toEqual({ pm10: null, pm25: null });
  });

  it.each([
    { name: "HTTP 500", response: jsonResponse({}, 500) },
    {
      name: "호출 한도 초과 결과 코드(22)",
      response: jsonResponse({ response: { header: { resultCode: "22" } } }),
    },
  ])("측정소 조회가 [$name]이면 예외로 알리고 측정소를 기억하지 않는다", async ({ response }) => {
    // Given
    const { adapter, requests } = createAdapter([response]);

    // When
    const result = adapter.findAirQuality(CELL);

    // Then
    await expect(result).rejects.toBeInstanceOf(AirkoreaRequestError);
    const paths = requests.map(toOperation);
    expect(paths).toHaveLength(1);
    expect(await memory.has(STATION_KEY)).toBe(false);
  });

  it("측정값 호출이 네트워크 오류면 예외로 알리고 찾은 측정소는 남긴다", async () => {
    // Given
    const { adapter } = createAdapter([stationList("종로구"), networkFailure]);

    // When
    const result = adapter.findAirQuality(CELL);

    // Then
    await expect(result).rejects.toThrow();
    expect(await memory.has(STATION_KEY)).toBe(true);
  });

  it("공급자 오류 뒤 1분 동안 같은 칸은 부르지 않고 바로 실패로 알린다", async () => {
    // Given
    const { adapter, requests } = createAdapter([
      jsonResponse({ response: { header: { resultCode: "22" } } }),
    ]);
    await expect(adapter.findAirQuality(CELL)).rejects.toBeInstanceOf(AirkoreaRequestError);
    // When
    const retried = adapter.findAirQuality(CELL);
    // Then
    await expect(retried).rejects.toMatchObject({ reason: "recent_failure" });
    const paths = requests.map(toOperation);
    expect(paths).toHaveLength(1);
    expect(await memory.ttl(WeatherReportCacheKey.airKoreaFailure(CELL.key))).toBe(60_000);
  });

  it('측정값이 모두 "-"이면 기억한 측정소를 지워 다음에 가까운 측정소를 다시 찾는다', async () => {
    // Given
    const { adapter } = createAdapter([stationList("중구"), measurement("-", "-")]);
    // When
    const result = await adapter.findAirQuality(CELL);
    // Then
    expect(result).toEqual({ pm10: null, pm25: null });
    expect(await memory.has(STATION_KEY)).toBe(false);
  });

  it("API 키가 없으면 부르지 않고 null이다", async () => {
    // Given
    config.kmaApiKey = undefined;
    const { adapter, requests } = createAdapter([]);

    // When
    const result = await adapter.findAirQuality(CELL);

    // Then
    expect(result).toBeNull();
    const paths = requests.map(toOperation);
    expect(paths).toEqual([]);
  });
});
