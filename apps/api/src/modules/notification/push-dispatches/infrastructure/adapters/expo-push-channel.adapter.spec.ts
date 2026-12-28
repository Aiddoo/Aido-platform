import { vi } from "vitest";

import { PushTicketId } from "#api/modules/notification/push-dispatches/domain/push-ticket-id.vo";
import { OutboundPolicyRegistry } from "#api/platform/resilience/outbound-policy.registry";
import { RecordingOperationalAlert } from "#test/doubles/platform/recording-operational-alert";
import { recordNestLogs } from "#test/setup/record-nest-logs";

import { RetryablePushProviderTransportError } from "../../application/push-dispatches.errors.js";
import { ExpoPushChannelAdapter } from "./expo-push-channel.adapter.js";
import { EXPO_PUSH_CHANNEL_CONFIG } from "./expo-push-channel.constants.js";
import { EXPO_PUSH_PAYLOAD_MAX_BYTE_LENGTH } from "./expo-push-message.mapper.js";

vi.hoisted(() => {
  process.env.EXPO_BASE_URL = "https://exp.host";
});

const token = "ExponentPushToken[notification14-synthetic-token]";
const credential = "notification14-synthetic-credential-not-real";
const body = "notification14-synthetic-private-body";
const privateMessage = `${credential}; token=${token}; body=${body}`;
const payload = () => ({
  channel: "EXPO" as const,
  platform: "IOS" as const,
  token,
  title: "fixture notification",
  body,
  priority: "high" as const,
  ttlSeconds: 3600,
});
const sendPath = "/--/api/v2/push/send";
let provider: ExpoPushChannelAdapter;
let logs: ReturnType<typeof recordNestLogs>;
let nativeFetch: ReturnType<typeof vi.spyOn>;
let expectedReplies: Array<{ path: string; response: Response }>;

// expo-server-sdk 8 sends through the global fetch, so the fixture answers it in order.
function reply(path: string, statusCode: number, data: unknown) {
  expectedReplies.push({
    path,
    response: new Response(JSON.stringify(data), {
      status: statusCode,
      headers: { "content-type": "application/json" },
    }),
  });
}
function expectPrivateLogsAbsent() {
  const logged = logs.text;
  for (const value of [credential, token, body]) {
    expect(logged).not.toContain(value);
  }
}

beforeEach(() => {
  expectedReplies = [];
  logs = recordNestLogs();
  nativeFetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const expected = expectedReplies.shift();
    if (!expected) {
      throw new Error("External fetch blocked by fixture");
    }
    expect(new URL(String(input)).pathname).toBe(expected.path);
    return expected.response;
  });
  provider = new ExpoPushChannelAdapter(
    { expoAccessToken: credential },
    new OutboundPolicyRegistry(new RecordingOperationalAlert()),
  );
});
afterEach(() => {
  try {
    expect(expectedReplies).toHaveLength(0);
    expectPrivateLogsAbsent();
  } finally {
    nativeFetch.mockRestore();
  }
});

describe("ExpoPushChannelAdapter — 설치된 SDK와 차단된 외부 네트워크", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ticket 결과를 입력 순서대로 공급자 중립 실패 분류로 바꾸고 원문은 로그에 남기지 않는다", async () => {
    // Given
    const secondToken = "ExpoPushToken[notification14-second-synthetic-token]";
    reply(sendPath, 200, {
      data: [
        { status: "ok", id: "accepted-fixture-ticket" },
        { status: "error", message: privateMessage, details: { error: "DeviceNotRegistered" } },
      ],
    });

    // When
    const results = await provider.sendBatch([payload(), { ...payload(), token: secondToken }]);

    // Then
    expect(results).toEqual([
      { token, status: "accepted", ticketId: PushTicketId.reconstitute("accepted-fixture-ticket") },
      {
        token: secondToken,
        status: "rejected",
        failure: {
          kind: "DEVICE_UNREGISTERED",
          providerCode: "DeviceNotRegistered",
          message: privateMessage,
        },
      },
    ]);
    expect(logs.messagesAt("warn")).toContainEqual({
      event: "notification.push-ticket.failed",
      provider: "expo",
      failureKind: "DEVICE_UNREGISTERED",
    });
  });

  it("알 수 없는 공급자 코드는 UNKNOWN으로 분류한다", async () => {
    // Given
    reply(sendPath, 200, {
      data: [{ status: "error", message: privateMessage, details: { error: privateMessage } }],
    });

    // When
    const [result] = await provider.sendBatch([payload()]);

    // Then
    expect(result).toMatchObject({ status: "rejected", failure: { kind: "UNKNOWN" } });
  });

  it("기기별 MessageRateExceeded는 그 메시지만 backoff 뒤 다시 보낸다", async () => {
    // Given
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const secondToken = "ExpoPushToken[notification14-rate-limited-token]";
    reply(sendPath, 200, {
      data: [
        { status: "ok", id: "first-accepted" },
        { status: "error", message: "rate", details: { error: "MessageRateExceeded" } },
      ],
    });
    reply(sendPath, 200, { data: [{ status: "ok", id: "retried-accepted" }] });

    // When
    const pending = provider.sendBatch([payload(), { ...payload(), token: secondToken }]);
    await vi.runAllTimersAsync();

    // Then
    await expect(pending).resolves.toEqual([
      { token, status: "accepted", ticketId: PushTicketId.reconstitute("first-accepted") },
      {
        token: secondToken,
        status: "accepted",
        ticketId: PushTicketId.reconstitute("retried-accepted"),
      },
    ]);
  });

  it("backoff를 다 써도 한도에 걸리면 토큰을 끄지 않는 RATE_LIMITED로 돌려준다", async () => {
    // Given
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const limited = { status: "error", message: "rate", details: { error: "MessageRateExceeded" } };
    for (
      let attempt = 0;
      attempt <= EXPO_PUSH_CHANNEL_CONFIG.rateExceededRetryDelaysMs.length;
      attempt++
    ) {
      reply(sendPath, 200, { data: [limited] });
    }

    // When
    const pending = provider.sendBatch([payload()]);
    await vi.runAllTimersAsync();

    // Then
    await expect(pending).resolves.toEqual([
      {
        token,
        status: "rejected",
        failure: { kind: "RATE_LIMITED", providerCode: "MessageRateExceeded", message: "rate" },
      },
    ]);
  });

  it("크기가 다른 발송이 겹쳐도 직전 1초 동안 500건을 보냈으면 기다린다", async () => {
    // Given
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    const sizes = [100, 100, 100, 100, 75, 25, 1];
    for (const size of sizes) {
      reply(sendPath, 200, {
        data: Array.from({ length: size }, (_, index) => ({ status: "ok", id: `ticket-${index}` })),
      });
    }

    // When
    const deliveries = sizes.map((size) =>
      provider.sendBatch(Array.from({ length: size }, payload)),
    );
    await vi.advanceTimersByTimeAsync(999);
    const requestsBeforeReset = nativeFetch.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1);
    const delivered = await Promise.all(deliveries);

    // Then
    expect(requestsBeforeReset).toBe(6);
    expect(delivered.map((results) => results.length)).toEqual(sizes);
    expect(delivered.flat().every((result) => result.status === "accepted")).toBe(true);
  });

  it("두 번째 청크 전송이 실패하면 앞선 ticket은 보존하고 미확인 기기만 재시도 대상으로 둔다", async () => {
    // Given
    reply(sendPath, 200, {
      data: Array.from({ length: 100 }, (_, index) => ({ status: "ok", id: `accepted-${index}` })),
    });
    reply(sendPath, 500, { errors: [{ code: "SERVER_ERROR", message: privateMessage }] });

    // When
    const results = await provider.sendBatch(Array.from({ length: 101 }, payload));

    // Then
    expect(results.slice(0, 100)).toEqual(
      Array.from({ length: 100 }, (_, index) => ({
        token,
        status: "accepted",
        ticketId: PushTicketId.reconstitute(`accepted-${index}`),
      })),
    );
    expect(results.slice(100)).toMatchObject([
      {
        token,
        status: "unconfirmed",
        error: {
          metadata: {
            providerName: "expo",
            resolvedPayloadCountBeforeFailure: 100,
            acceptedTicketCountBeforeFailure: 100,
            unconfirmedPayloadCount: 1,
            unattemptedPayloadCount: 0,
          },
          cause: { message: privateMessage, statusCode: 500 },
        },
      },
    ]);
    expect(logs.messagesAt("error")).toContainEqual(
      expect.objectContaining({
        event: "notification.push-transport.failed",
        statusCode: 500,
        acceptedTicketCountBeforeFailure: 100,
      }),
    );
  });

  it("한도 재전송이 끊겨도 확정된 거절과 수락은 원래 위치에 남고 중간 한도 오류는 확정하지 않는다", async () => {
    // Given
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const throttled = "ExpoPushToken[throttled]";
    reply(sendPath, 200, {
      data: [
        { status: "error", message: "rate", details: { error: "MessageRateExceeded" } },
        { status: "ok", id: "accepted" },
      ],
    });
    reply(sendPath, 500, { errors: [{ code: "SERVER_ERROR", message: privateMessage }] });

    // When
    const sending = provider.sendBatch([
      { ...payload(), token: "invalid" },
      { ...payload(), token: throttled },
      payload(),
    ]);
    await vi.runAllTimersAsync();

    // Then
    await expect(sending).resolves.toMatchObject([
      { token: "invalid", status: "rejected", failure: { kind: "INVALID_TOKEN" } },
      {
        token: throttled,
        status: "unconfirmed",
        error: { metadata: { unconfirmedPayloadCount: 1 } },
      },
      { token, status: "accepted", ticketId: PushTicketId.reconstitute("accepted") },
    ]);
  });

  it("Expo가 30초 안에 응답하지 않으면 기다리기를 멈추고 미확인 재시도 오류로 넘긴다", async () => {
    // Given
    vi.useFakeTimers();
    nativeFetch.mockImplementationOnce(() => new Promise<Response>(() => {}));
    const sending = provider.sendBatch([payload()]).catch((cause: unknown) => cause);
    // When
    await vi.advanceTimersByTimeAsync(30_000);
    const failure = await sending;
    // Then
    expect(failure).toBeInstanceOf(RetryablePushProviderTransportError);
    expect(failure).toMatchObject({
      metadata: { providerName: "expo", unconfirmedPayloadCount: 1 },
      cause: { name: "OutboundTimeoutError", policy: "expo", timeoutMs: 30_000 },
    });
  });

  it("시간이 초과된 전송이 아직 끝나지 않으면 큐에 쌓지 않고 실제 종료 뒤 다시 받는다", async () => {
    // Given
    vi.useFakeTimers();
    const slots = EXPO_PUSH_CHANNEL_CONFIG.maxConcurrentRequests;
    const requests = Array.from({ length: slots }, () => Promise.withResolvers<Response>());
    for (const request of requests) {
      nativeFetch.mockImplementationOnce(() => request.promise);
    }
    const sending = Promise.allSettled(requests.map(() => provider.sendBatch([payload()])));
    await vi.advanceTimersByTimeAsync(30_000);
    await sending;

    // When
    const overflow = await provider.sendBatch([payload()]).catch((error: unknown) => error);
    for (const request of requests) {
      request.resolve(Response.json({ data: [{ status: "ok", id: "late" }] }));
    }
    await vi.advanceTimersByTimeAsync(0);
    reply(sendPath, 200, { data: [{ status: "ok", id: "next" }] });
    const next = await provider.sendBatch([payload()]);

    // Then
    expect(overflow).toMatchObject({
      cause: { reason: "bulkhead-full" },
      metadata: { unattemptedPayloadCount: 1, unconfirmedPayloadCount: 0 },
    });
    expect(nativeFetch).toHaveBeenCalledTimes(slots + 1);
    expect(next).toMatchObject([{ status: "accepted" }]);
  });

  it("ticket 수가 맞지 않으면 SDK 오류를 재시도 가능한 transport 오류로 감싼다", async () => {
    // Given
    reply(sendPath, 200, { data: [{ status: "ok", id: "only-one-ticket" }] });

    // When
    const failure = await provider.sendBatch([payload(), payload()]).catch((caught) => caught);

    // Then
    expect(failure).toBeInstanceOf(RetryablePushProviderTransportError);
    expect(failure).toMatchObject({
      metadata: { resolvedPayloadCountBeforeFailure: 0, unconfirmedPayloadCount: 2 },
    });
  });

  it("아직 결과가 없는 receipt는 빼고 실패 receipt는 공급자 중립 분류로 돌려준다", async () => {
    // Given
    reply("/--/api/v2/push/getReceipts", 200, {
      data: {
        fresh: {
          status: "error",
          message: privateMessage,
          details: { error: "DeviceNotRegistered" },
        },
        delivered: { status: "ok" },
      },
    });

    // When
    const result = provider.readReceipts([
      PushTicketId.reconstitute("missing"),
      PushTicketId.reconstitute("fresh"),
      PushTicketId.reconstitute("delivered"),
    ]);

    // Then
    await expect(result).resolves.toEqual([
      {
        ticketId: PushTicketId.reconstitute("fresh"),
        status: "failed",
        failure: {
          kind: "DEVICE_UNREGISTERED",
          providerCode: "DeviceNotRegistered",
          message: privateMessage,
        },
      },
      { ticketId: PushTicketId.reconstitute("delivered"), status: "delivered" },
    ]);
  });

  it("형식이 틀린 토큰과 큰 payload는 보내지 않고 순서를 지켜 실패로 돌려준다", async () => {
    // Given
    reply(sendPath, 200, { data: [{ status: "ok", id: "accepted-last" }] });

    // When
    const results = await provider.sendBatch([
      { ...payload(), token: "invalid-token" },
      { ...payload(), body: "x".repeat(EXPO_PUSH_PAYLOAD_MAX_BYTE_LENGTH) },
      payload(),
    ]);

    // Then
    expect(results).toMatchObject([
      { status: "rejected", failure: { kind: "INVALID_TOKEN" } },
      { status: "rejected", failure: { kind: "PAYLOAD_TOO_LARGE" } },
      { status: "accepted", ticketId: PushTicketId.reconstitute("accepted-last") },
    ]);
  });

  it("빈 배치는 공급자를 부르지 않는다", async () => {
    // When
    const result = provider.sendBatch([]);

    // Then
    await expect(result).resolves.toEqual([]);
  });
});
