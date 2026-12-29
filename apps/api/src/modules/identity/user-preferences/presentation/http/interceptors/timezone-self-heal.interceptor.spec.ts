import type { IncomingHttpHeaders } from "node:http";

import { lastValueFrom, type Observable, of, Subject, throwError } from "rxjs";

import { sessionExpired } from "#api/modules/identity/sessions/application/sessions.errors";
import { FixedClock } from "#test/doubles/platform/fixed-clock";
import type { RecordingNestLogger } from "#test/doubles/platform/recording-nest-logger";
import { createStubExecutionContext } from "#test/doubles/platform/stub-execution-context";
import {
  createRequestClientReader,
  runWithRequestHeaders,
} from "#test/doubles/platform/stub-request-client";
import { createUserSettingsFixture } from "#test/fixtures/identity/user-settings-scenario.fixture";
import { recordNestLogs } from "#test/setup/record-nest-logs";

import {
  type RefreshPushTimezoneCommand,
  RefreshPushTimezoneUseCase,
} from "../../../application/use-cases/refresh-push-timezone.use-case.js";
import { UserPreferenceLogEvent } from "../../../application/user-preferences.log-events.js";
import {
  TIMEZONE_SELF_HEAL_MAX_ENTRIES,
  TIMEZONE_SELF_HEAL_TTL_MS,
  TimezoneSelfHealInterceptor,
} from "./timezone-self-heal.interceptor.js";

class RecordingRefreshPushTimezone extends RefreshPushTimezoneUseCase {
  readonly commands: RefreshPushTimezoneCommand[] = [];
  readonly #outcomes: Array<() => Promise<void>> = [];

  constructor() {
    super(createUserSettingsFixture());
  }

  thenSettle(...outcomes: Array<() => Promise<void>>): void {
    this.#outcomes.push(...outcomes);
  }

  // 인터셉터가 붙이는 catch가 바로 다음 tick에 돌도록 async로 감싸지 않는다
  override execute(command: RefreshPushTimezoneCommand): Promise<void> {
    this.commands.push(command);
    return this.#outcomes.shift()?.() ?? Promise.resolve();
  }
}

describe("TimezoneSelfHealInterceptor", () => {
  let refresh: RecordingRefreshPushTimezone;
  let clock: FixedClock;
  let nestLogger: RecordingNestLogger;
  let interceptor: TimezoneSelfHealInterceptor;

  beforeEach(() => {
    refresh = new RecordingRefreshPushTimezone();
    clock = new FixedClock(Temporal.Instant.from("2026-01-16T09:00:00.000Z"));
    nestLogger = recordNestLogs();
    interceptor = new TimezoneSelfHealInterceptor(refresh, createRequestClientReader(), clock);
  });

  const intercept = (userId: string | undefined, headers: IncomingHttpHeaders) => {
    const user = userId == null ? undefined : { userId };
    const { context } = createStubExecutionContext({ user });
    return runWithRequestHeaders(headers, () =>
      interceptor.intercept(context, { handle: () => of("ok") }),
    );
  };

  const interceptRefresh = (response: Observable<unknown>) => {
    const { context } = createStubExecutionContext({
      user: { userId: "u1", refreshToken: "refresh" },
    });
    return interceptor.intercept(context, { handle: () => response });
  };

  it("세션 만료 오류를 그대로 전달하고 다음 정상 갱신의 시간대만 저장한다", async () => {
    // Given
    const error = sessionExpired();
    const headers = { "x-timezone": "Asia/Seoul" };

    // When
    const rejected = runWithRequestHeaders(headers, () =>
      lastValueFrom(interceptRefresh(throwError(() => error))),
    );

    // Then
    await expect(rejected).rejects.toBe(error);
    expect(refresh.commands).toEqual([]);
    const renewed = runWithRequestHeaders(headers, () => lastValueFrom(interceptRefresh(of("ok"))));
    await expect(renewed).resolves.toBe("ok");
    expect(refresh.commands).toEqual([{ userId: "u1", timezone: "Asia/Seoul" }]);
  });

  it("갱신 도중 구독을 취소하면 핸들러 구독을 해제하고 시간대를 저장하지 않는다", () => {
    // Given
    const response = new Subject<string>();

    // When
    runWithRequestHeaders({ "x-timezone": "Asia/Seoul" }, () => {
      const subscription = interceptRefresh(response).subscribe();
      response.next("pending");
      subscription.unsubscribe();
    });

    // Then
    expect(response.observed).toBe(false);
    expect(refresh.commands).toEqual([]);
  });

  it("인증 유저 + 유효한 X-Timezone이면 자가치유를 요청한다", () => {
    // When
    intercept("u1", { "x-timezone": "Asia/Seoul" });

    // Then
    expect(refresh.commands).toEqual([{ userId: "u1", timezone: "Asia/Seoul" }]);
  });

  it("미인증(user 없음)이면 요청하지 않는다", () => {
    // When
    intercept(undefined, { "x-timezone": "Asia/Seoul" });

    // Then
    expect(refresh.commands).toEqual([]);
  });

  it("무효·누락·고정 오프셋·UTC 타임존 헤더면 요청하지 않아 저장값을 지킨다", () => {
    // When
    intercept("u1", {});
    intercept("u1", { "x-timezone": "Mars/Olympus" });
    intercept("u1", { "x-timezone": "+09:00" });
    intercept("u1", { "x-timezone": "UTC" });

    // Then
    expect(refresh.commands).toEqual([]);
  });

  it("같은 tz는 스로틀 창 안에서 한 번만 요청한다", () => {
    // When
    intercept("u1", { "x-timezone": "Asia/Seoul" });
    intercept("u1", { "x-timezone": "Asia/Seoul" });

    // Then
    expect(refresh.commands).toEqual([{ userId: "u1", timezone: "Asia/Seoul" }]);
  });

  it("tz가 바뀌면 즉시 다시 요청한다 (여행 등)", () => {
    // When
    intercept("u1", { "x-timezone": "Asia/Seoul" });
    intercept("u1", { "x-timezone": "America/New_York" });

    // Then
    expect(refresh.commands).toEqual([
      { userId: "u1", timezone: "Asia/Seoul" },
      { userId: "u1", timezone: "America/New_York" },
    ]);
  });

  it("기기 두 대가 번갈아 요청하면 스로틀에 막히지 않고 마지막 요청의 시간대를 반영한다", () => {
    // Given
    const phone = { "x-timezone": "America/New_York" };
    const tablet = { "x-timezone": "Asia/Seoul" };

    // When
    intercept("u1", phone);
    intercept("u1", tablet);
    intercept("u1", phone);

    // Then
    expect(refresh.commands.map((command) => command.timezone)).toEqual([
      "America/New_York",
      "Asia/Seoul",
      "America/New_York",
    ]);
  });

  it("타임존 저장에 실패하면 같은 타임존의 다음 요청에서 다시 시도한다", async () => {
    // Given
    const headers = { "x-timezone": "Asia/Seoul" };
    refresh.thenSettle(() => Promise.reject(new Error("민감한 요청 원문")));

    // When
    intercept("u1", headers);
    await Promise.resolve();
    intercept("u1", headers);

    // Then
    expect(refresh.commands).toHaveLength(2);
    expect(nestLogger.messagesAt("error")).toEqual([
      {
        event: UserPreferenceLogEvent.TIMEZONE_HEAL_FAILED,
        userId: "u1",
        timezone: "Asia/Seoul",
        errorType: "Error",
      },
    ]);
    expect(nestLogger.text).not.toContain("민감한 요청 원문");
  });

  it("이전 타임존의 늦은 실패가 여행 후 성공한 새 타임존의 스로틀을 지우지 않는다", async () => {
    // Given
    const pendingSeoul = Promise.withResolvers<void>();
    refresh.thenSettle(() => pendingSeoul.promise);
    const tokyo = { "x-timezone": "Asia/Tokyo" };

    // When
    intercept("u1", { "x-timezone": "Asia/Seoul" });
    intercept("u1", tokyo);
    pendingSeoul.reject(new Error("이전 요청의 저장 실패"));
    await Promise.resolve();
    intercept("u1", tokyo);

    // Then
    expect(refresh.commands.map((command) => command.timezone)).toEqual([
      "Asia/Seoul",
      "Asia/Tokyo",
    ]);
  });

  it("같은 타임존은 스로틀 만료 직전까지 생략하고 정확한 만료 시점에 다시 반영한다", () => {
    // Given
    const headers = { "x-timezone": "Asia/Seoul" };
    intercept("u1", headers);

    // When
    clock.advanceBy({ milliseconds: TIMEZONE_SELF_HEAL_TTL_MS - 1 });
    intercept("u1", headers);
    const beforeExpiry = refresh.commands.length;
    clock.advanceBy({ milliseconds: 1 });
    intercept("u1", headers);

    // Then
    expect(beforeExpiry).toBe(1);
    expect(refresh.commands).toHaveLength(2);
  });

  it("빈 사용자 ID는 기존과 동일하게 timezone 저장 요청을 보내지 않는다", () => {
    // When
    intercept("", { "x-timezone": "Asia/Seoul" });

    // Then
    expect(refresh.commands).toEqual([]);
  });

  it("스로틀 중인 사용자가 상한을 넘으면 가장 오래 안 본 사용자부터 잊어 크기를 상한 안에 둔다", () => {
    // Given
    const headers = { "x-timezone": "Asia/Seoul" };
    intercept("oldest", headers);
    for (let index = 0; index < TIMEZONE_SELF_HEAL_MAX_ENTRIES; index += 1) {
      intercept(`user-${index}`, headers);
    }
    const commandsBefore = refresh.commands.length;

    // When
    intercept(`user-${TIMEZONE_SELF_HEAL_MAX_ENTRIES - 1}`, headers);
    intercept("oldest", headers);

    // Then
    expect(refresh.commands.slice(commandsBefore)).toEqual([
      { userId: "oldest", timezone: "Asia/Seoul" },
    ]);
  });
});
