import { HttpClient } from "@nestjs/http-client";
import type { MockInstance } from "vitest";

import { OutboundPolicyRegistry } from "#api/platform/resilience/outbound-policy.registry";
import { DAY_MS } from "#api/shared/domain/time/time-units";
import { RecordingOperationalAlert } from "#test/doubles/platform/recording-operational-alert";
import { suppressLogger } from "#test/setup/suppress-logger";

import { StoreSubscriptionId } from "../../../domain/store-subscription-id.vo.js";
import { RevenueCatStoreSubscriptionStatusAdapter } from "./revenuecat-store-subscription-status.adapter.js";
import { RevenueCatRequestError } from "./revenuecat.errors.js";

const PROJECT_ID = "proj1ab2c3d4";
const CHAIN_ID = "GPA.1234-5678-9012-34567";
const PERIOD_ENDS_AT_MS = 1_893_456_000_000;

// RevenueCat REST v2 문서의 Subscription 예시(https://www.revenuecat.com/docs/api-v2/subscription-data-model)
const SUBSCRIPTION_LIST = {
  object: "list",
  items: [
    {
      object: "subscription",
      id: "sub1ab2c3d4e5",
      customer_id: "19b8de26-77c1-49f1-aa18-019a391603e2",
      original_customer_id: "19b8de26-77c1-49f1-aa18-019a391603e2",
      product_id: "prod1a2b3c4d5e",
      starts_at: 1_658_399_423_658,
      current_period_starts_at: 1_658_399_423_658,
      current_period_ends_at: PERIOD_ENDS_AT_MS,
      ends_at: PERIOD_ENDS_AT_MS,
      gives_access: true,
      pending_payment: false,
      auto_renewal_status: "will_renew",
      status: "trialing",
      environment: "production",
      store: "play_store",
      store_subscription_identifier: "GPA.1234-5678-9012-34567..0",
      ownership: "purchased",
      country: "US",
      management_url: "https://play.google.com/store/account/subscriptions",
      entitlements: { object: "list", items: [], next_page: null, url: "/v2/..." },
      pending_changes: null,
    },
  ],
  next_page: null,
  url: `/v2/projects/${PROJECT_ID}/subscriptions`,
};

const PRODUCT = {
  object: "product",
  id: "prod1a2b3c4d5e",
  store_identifier: "com.aido.pro.yearly:yearly-base",
  type: "subscription",
  state: "active",
  app_id: "app1a2b3c4",
  created_at: 1_658_399_423_658,
  display_name: "Aido Pro Yearly",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function createAdapter(revenuecat: { apiV2SecretKey?: string; projectId?: string }) {
  return new RevenueCatStoreSubscriptionStatusAdapter(
    new HttpClient({ retry: false, throwOnHttpError: false }),
    {
      revenuecat: {
        apiV2SecretKey: revenuecat.apiV2SecretKey,
        projectId: revenuecat.projectId,
      },
    },
    new OutboundPolicyRegistry(new RecordingOperationalAlert()),
  );
}

describe("RevenueCatStoreSubscriptionStatusAdapter — RevenueCat v2 구독 상태 읽기", () => {
  let fetchSpy: MockInstance<typeof globalThis.fetch>;

  beforeEach(() => {
    suppressLogger();
    fetchSpy = vi.spyOn(globalThis, "fetch");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("상품이 늘어도 최근 64개만 보관하고 밀려난 상품은 다음 대조에서 다시 읽는다", async () => {
    // Given
    const lookups: string[] = [];
    fetchSpy.mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/subscriptions")) {
        const productId = url.searchParams.get("store_subscription_identifier");
        return json({
          ...SUBSCRIPTION_LIST,
          items: [{ ...SUBSCRIPTION_LIST.items[0], product_id: productId }],
        });
      }
      const id = url.pathname.split("/").at(-1) ?? "";
      lookups.push(id);
      return json({ ...PRODUCT, id, store_identifier: `store-${id}` });
    });
    const reader = createAdapter({ apiV2SecretKey: "sk_test", projectId: PROJECT_ID });
    const read = (index: number) =>
      reader.read([StoreSubscriptionId.reconstitute(`product-${index}`)]);
    for (let index = 0; index < 64; index++) {
      await read(index);
    }

    // When
    await read(0);
    await read(64);
    const retained = await read(0);
    const reloaded = await read(1);

    // Then
    expect(retained?.[0]?.productId).toBe("store-product-0");
    expect(reloaded?.[0]?.productId).toBe("store-product-1");
    expect(lookups).toHaveLength(66);
    expect(lookups.slice(-2)).toEqual(["product-64", "product-1"]);
  });

  it("계속 쓰는 상품은 재사용하고 31일 넘게 안 쓴 상품은 실패한 조회를 저장하지 않는다", async () => {
    // Given
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = Date.now();
    const products = [
      json(PRODUCT),
      json({}, 503),
      json({ ...PRODUCT, store_identifier: "refreshed" }),
    ];
    fetchSpy.mockImplementation(async (input) => {
      if (String(input).includes("/products/")) {
        return products.shift() ?? json({}, 500);
      }
      return json(SUBSCRIPTION_LIST);
    });
    const reader = createAdapter({ apiV2SecretKey: "sk_test", projectId: PROJECT_ID });
    const read = () => reader.read([StoreSubscriptionId.reconstitute(CHAIN_ID)]);
    await read();
    vi.setSystemTime(start + 30 * DAY_MS);
    await read();

    // When
    vi.setSystemTime(start + 60 * DAY_MS);
    const active = await read();
    vi.setSystemTime(start + 92 * DAY_MS);
    const failed = await read().catch((error: unknown) => error);
    const refreshed = await read();

    // Then
    expect(active?.[0]?.productId).toBe(PRODUCT.store_identifier);
    expect(failed).toBeInstanceOf(RevenueCatRequestError);
    expect(refreshed?.[0]?.productId).toBe("refreshed");
  });

  it("우리 체인 키로 찾은 문서 예시 응답을 대조 상태로 바꾸고 상품은 스토어 식별자로 읽는다", async () => {
    // Given
    fetchSpy.mockImplementation(async (input) =>
      String(input).includes("/products/") ? json(PRODUCT) : json(SUBSCRIPTION_LIST),
    );
    const reader = createAdapter({ apiV2SecretKey: "sk_test", projectId: PROJECT_ID });

    // When
    const states = await reader.read([StoreSubscriptionId.reconstitute(CHAIN_ID)]);

    // Then
    expect(states).toEqual([
      {
        storeSubscriptionId: CHAIN_ID,
        productId: "com.aido.pro.yearly:yearly-base",
        periodEndsAt: Temporal.Instant.fromEpochMilliseconds(PERIOD_ENDS_AT_MS),
        willRenew: true,
        isTrial: true,
        givesAccess: true,
      },
    ]);
    const searchUrl = new URL(String(fetchSpy.mock.calls[0]?.[0]));
    expect(searchUrl.pathname).toBe(`/v2/projects/${PROJECT_ID}/subscriptions`);
    expect(searchUrl.searchParams.get("store_subscription_identifier")).toBe(CHAIN_ID);
  });

  it("비밀 키나 프로젝트 ID가 없으면 호출하지 않고 null이다", async () => {
    // Given
    const reader = createAdapter({ projectId: PROJECT_ID });

    // When
    const states = await reader.read([StoreSubscriptionId.reconstitute(CHAIN_ID)]);

    // Then
    expect(states).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    { name: "5xx", response: () => json({ type: "server_error" }, 503) },
    { name: "형식이 다른 응답", response: () => json({ object: "list", items: [{ id: 1 }] }) },
  ])("[$name]이면 던져 잡이 다시 시도하게 한다", async ({ response }) => {
    // Given
    fetchSpy.mockImplementation(async () => response());
    const reader = createAdapter({ apiV2SecretKey: "sk_test", projectId: PROJECT_ID });

    // When
    const reading = reader.read([StoreSubscriptionId.reconstitute(CHAIN_ID)]);

    // Then
    await expect(reading).rejects.toBeInstanceOf(RevenueCatRequestError);
  });
});
