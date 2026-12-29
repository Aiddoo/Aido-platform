import { voiceNoteDigestResponseSchema } from "@aido/api/contracts/voice/v1";
import { ErrorCode } from "@aido/api/errors";
import { PLAN_CATALOG } from "@aido/api/vocabulary";

import { QUOTA_RESERVATION_TAKEOVER_AFTER_MS } from "#api/modules/access/quota-charges/domain/quota-charges.constants";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { createAiGenerationError } from "#test/doubles/ai-assistance/fake-ai.generator";
import { InMemoryPlanResultReplay } from "#test/doubles/voice/in-memory-plan-result-replay";
import { RecordingVoiceDigestNotifier } from "#test/doubles/voice/recording-voice-digest-notifier";
import { StubPlanningContextReader } from "#test/doubles/voice/stub-planning-context.reader";
import {
  ACCESS_FIXTURE_NOW,
  createAccessUserFixture,
} from "#test/fixtures/access/access-user.fixture";
import { createPlanFlowFixture } from "#test/fixtures/voice/plan-flow.fixture";
import {
  digestDraft,
  memoActionDraft,
  todoActionDraft,
} from "#test/fixtures/voice/voice-plan.fixture";

import type { VoiceDigestResult } from "../ports/voice-digest-result-replay.port.js";
import {
  DigestVoiceNoteUseCase,
  type DigestVoiceNoteCommand,
} from "./digest-voice-note.use-case.js";

const { maxCharacters } = PLAN_CATALOG.VOICE_NOTE.perUse;
const NEXT_MONTH = new Date("2026-06-01T00:00:00.000Z");
const FREE = { role: "USER", subscriptionStatus: "FREE", accessDeadline: null } as const;
const PREMIUM = { role: "USER", subscriptionStatus: "ACTIVE", accessDeadline: NEXT_MONTH } as const;
const ADMIN = { role: "ADMIN", subscriptionStatus: "FREE", accessDeadline: null } as const;
// vi.waitFor는 50ms마다 본다. 정리가 끝나기 전에 다음 동작을 하도록 그보다 넉넉히 둔다
const AI_DELAY_MS = 200;
const NOTIFY_WHEN_DONE = { noteId: "note-1" } as const;

const segments = [
  { startMs: 0, text: "다음 주 일정을 정했습니다.", isBookmarked: false },
  { startMs: 4200, text: "회의록은 제가 보냅니다.", isBookmarked: true },
];

function setup(ledgerInput: Parameters<typeof createPlanFlowFixture>[0] = {}) {
  const fixture = createPlanFlowFixture(ledgerInput);
  const replay = new InMemoryPlanResultReplay<VoiceDigestResult>();
  const notifier = new RecordingVoiceDigestNotifier();
  const useCase = new DigestVoiceNoteUseCase({
    runner: fixture.runner,
    generator: fixture.generator,
    contextReader: new StubPlanningContextReader(),
    requestLocaleResolver: fixture.requestLocaleResolver,
    replay,
    notifier,
    clock: fixture.clock,
    logger: fixture.logger,
  });
  const execute = (overrides: Partial<Omit<DigestVoiceNoteCommand, "userId">> = {}) =>
    useCase.execute({
      userId: fixture.userId,
      text: "다음 주 일정을 정했습니다. 회의록은 제가 보냅니다.",
      durationSeconds: 60,
      segments,
      idempotencyKey: "key-1",
      timezone: "Asia/Seoul",
      requestedLocale: "ko",
      spokenAt: null,
      appVersion: undefined,
      notifyWhenDone: null,
      ...overrides,
    });
  const used = async () =>
    (await fixture.ledger.read(UserId.reconstitute(fixture.userId), "VOICE_NOTE")).used;
  return { ...fixture, replay, notifier, execute, used };
}

describe("DigestVoiceNoteUseCase", () => {
  describe("녹음 길이 확인(거절하지 않고 경보만)", () => {
    const { maxSeconds } = PLAN_CATALOG.VOICE_NOTE.perUse;

    it("등급 상한을 허용 오차보다 넘긴 녹음은 거절하지 않고 운영 경보를 올린다", async () => {
      // Given
      const { aiGenerator, execute, alert } = setup();
      aiGenerator.setRawResponse(digestDraft());
      const durationSeconds = maxSeconds.free + 31;

      // When
      const response = await execute({ durationSeconds });

      // Then
      expect(response.charged).toBe(true);
      expect(alert.alerts).toEqual([
        expect.objectContaining({
          key: "voice.note-digest.duration.exceeded",
          severity: "warning",
          details: { durationSeconds, maxSeconds: maxSeconds.free },
        }),
      ]);
    });

    it("허용 오차 안의 녹음은 경보를 올리지 않는다", async () => {
      // Given
      const { aiGenerator, execute, alert } = setup();
      aiGenerator.setRawResponse(digestDraft());

      // When
      await execute({ durationSeconds: maxSeconds.free + 30 });

      // Then
      expect(alert.alerts).toEqual([]);
    });
  });

  it("핵심 내용의 시각은 AI가 고른 문장 번호로 앱이 보낸 값에서 찾는다", async () => {
    // Given
    const { aiGenerator, execute, used } = setup();
    aiGenerator.setRawResponse(
      digestDraft({
        keyPoints: [
          { text: "회의록", sentenceIndex: 1 },
          { text: "번호 없음", sentenceIndex: null },
          { text: "범위 밖", sentenceIndex: 99 },
        ],
      }),
    );

    // When
    const response = await execute();

    // Then
    const parsed = voiceNoteDigestResponseSchema.parse(response);
    expect(parsed.keyPoints).toEqual([
      { text: "회의록", startMs: 4200 },
      { text: "번호 없음", startMs: null },
      { text: "범위 밖", startMs: null },
    ]);
    expect(parsed.charged).toBe(true);
    expect(await used()).toBe(1);
  });

  it("프롬프트에 시각을 보내지 않아 AI가 시간을 지어낼 수 없다", async () => {
    // Given
    const { aiGenerator, execute } = setup();
    aiGenerator.setRawResponse(digestDraft());

    // When
    await execute();

    // Then
    expect(aiGenerator.getLastPrompt()).not.toContain("4200");
  });

  describe("할 일이 0개인 정리", () => {
    it.each([
      { name: "요약만", draft: { todos: [], keyPoints: [] } },
      { name: "핵심 내용만", draft: { todos: [], summary: "" } },
      { name: "요약과 핵심 내용", draft: { todos: [] } },
    ])("$name 돌려주면 1회를 확정해 charged:true다", async ({ draft }) => {
      // Given
      const { aiGenerator, execute, used, quotaChargeRepository } = setup();
      aiGenerator.setRawResponse(digestDraft(draft));

      // When
      const response = await execute();

      // Then
      expect(response.charged).toBe(true);
      expect(response.featureQuota).toMatchObject({ used: 1 });
      expect(await used()).toBe(1);
      expect([...quotaChargeRepository.all]).toEqual([
        expect.objectContaining({ status: "COMMITTED", refundReason: null }),
      ]);
    });

    it("메모만 있어도 돌려줄 내용이 있으니 1회를 확정한다", async () => {
      // Given
      const { aiGenerator, execute, used } = setup();
      aiGenerator.setRawResponse(
        digestDraft({ summary: "", keyPoints: [], todos: [], memo: memoActionDraft() }),
      );

      // When
      const response = await execute();

      // Then
      expect(response.charged).toBe(true);
      expect(await used()).toBe(1);
    });

    it("같은 키의 재요청은 AI를 다시 부르지 않고 같은 결과와 charged:true를 주며 한 번만 차감한다", async () => {
      // Given
      const { aiGenerator, execute, used } = setup();
      aiGenerator.setRawResponse(digestDraft({ todos: [] }));
      const first = await execute();

      // When
      const second = await execute();

      // Then
      expect(second.summary).toBe(first.summary);
      expect(second.plan).toEqual(first.plan);
      expect([first.charged, second.charged]).toEqual([true, true]);
      expect(second.featureQuota).toMatchObject({ used: 1 });
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(await used()).toBe(1);
    });

    it("기억한 결과를 잃은 재요청은 추가 차감 없이 같은 행에서 다시 만든다", async () => {
      // Given
      const { aiGenerator, execute, replay, used, quotaChargeRepository } = setup();
      aiGenerator.setRawResponse(digestDraft({ todos: [] }));
      await execute();
      replay.results.clear();
      aiGenerator.setRawResponse(digestDraft({ todos: [] }));

      // When
      const second = await execute();

      // Then
      expect(second.charged).toBe(true);
      expect(aiGenerator.getCallCount()).toBe(2);
      expect(await used()).toBe(1);
      expect([...quotaChargeRepository.all]).toEqual([
        expect.objectContaining({ status: "COMMITTED", attempt: 2 }),
      ]);
    });

    it("다시 만든 정리도 이미 차감된 요청이라 charged:true다", async () => {
      // Given
      const { aiGenerator, execute, replay, used } = setup();
      aiGenerator.setRawResponse(digestDraft({ todos: [] }));
      await execute();
      replay.results.clear();
      aiGenerator.setRawResponse(digestDraft({ todos: [] }));

      // When
      const second = await execute();

      // Then
      expect(second.charged).toBe(true);
      expect(await used()).toBe(1);
    });

    it("다시 만들기가 실패하면 환불하고 차감하지 않았다고 답한다", async () => {
      // Given
      const { aiGenerator, execute, replay, used } = setup();
      aiGenerator.setRawResponse(digestDraft({ todos: [] }));
      await execute();
      replay.results.clear();
      aiGenerator.setInvalidResponse(createAiGenerationError("UPSTREAM"));

      // When
      const failure = execute();

      // Then
      await expect(failure).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1301,
        details: { charged: false },
      });
      expect(await used()).toBe(0);
    });

    it.each([
      { tier: "FREE", input: FREE, limit: PLAN_CATALOG.VOICE_NOTE.free },
      { tier: "PREMIUM", input: PREMIUM, limit: PLAN_CATALOG.VOICE_NOTE.fairUse.premium },
      { tier: "ADMIN", input: ADMIN, limit: PLAN_CATALOG.VOICE_NOTE.fairUse.premium },
    ])("[$tier]은 할 일 없는 정리도 사용량에 기록한다", async ({ input, limit }) => {
      // Given
      const { aiGenerator, execute, used } = setup(input);
      aiGenerator.setRawResponse(digestDraft({ todos: [] }));

      // When
      const response = await execute();

      // Then
      expect(response.charged).toBe(true);
      expect(response.featureQuota).toMatchObject({ limit, used: 1 });
      expect(await used()).toBe(1);
    });
  });

  it("빈 결과(AI_1302)로 환불된 키를 다시 보내면 만들어지고 순 차감은 한 번이다", async () => {
    // Given
    const { aiGenerator, execute, used, quotaChargeRepository } = setup();
    aiGenerator.setRawResponse(digestDraft({ title: " ", summary: "", keyPoints: [], todos: [] }));
    await expect(execute()).rejects.toMatchObject({
      errorCode: ErrorCode.AI_1302,
      details: { charged: false },
    });
    aiGenerator.setRawResponse(digestDraft({ todos: [] }));

    // When
    const second = await execute();

    // Then
    expect(second.charged).toBe(true);
    expect(await used()).toBe(1);
    expect([...quotaChargeRepository.all]).toEqual([
      expect.objectContaining({ status: "COMMITTED", attempt: 2 }),
    ]);
  });

  it("같은 키가 계속 빈 결과면 매번 환불되어 차감이 쌓이지 않는다", async () => {
    // Given
    const { aiGenerator, execute, used } = setup();

    // When
    for (const _attempt of [1, 2, 3]) {
      aiGenerator.setRawResponse(
        digestDraft({ title: " ", summary: "", keyPoints: [], todos: [] }),
      );
      await expect(execute()).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1302,
        details: { charged: false },
      });
    }

    // Then
    expect(await used()).toBe(0);
  });

  it("돌려줄 내용이 전혀 없으면 환불하고 AI_1302다", async () => {
    // Given
    const { aiGenerator, execute, used, quotaChargeRepository } = setup();
    aiGenerator.setRawResponse(digestDraft({ title: " ", summary: "", keyPoints: [], todos: [] }));

    // When
    const failure = execute();

    // Then
    await expect(failure).rejects.toMatchObject({
      errorCode: ErrorCode.AI_1302,
      details: { charged: false },
    });
    expect(await used()).toBe(0);
    expect([...quotaChargeRepository.all]).toEqual([
      expect.objectContaining({ status: "REFUNDED", refundReason: "NO_ACTION", attempt: 1 }),
    ]);
  });

  it("돌려줄 내용이 없는데 환불에 실패하면 charged:false를 말하지 않는다", async () => {
    // Given
    const { aiGenerator, execute, quota } = setup();
    aiGenerator.setRawResponse(digestDraft({ title: " ", summary: "", keyPoints: [], todos: [] }));
    quota.refund = async () => false;

    // When
    const failure = execute();

    // Then
    await expect(failure).rejects.toMatchObject({
      errorCode: ErrorCode.AI_1302,
      details: undefined,
    });
  });

  it("정리한 결과를 저장하지 못하면 예약을 돌려주고 완료 알림을 보내지 않는다", async () => {
    // Given
    const { aiGenerator, execute, notifier, replay, used } = setup();
    aiGenerator.setRawResponse(digestDraft());
    replay.save = async () => {
      throw new Error("결과 저장 실패");
    };

    // When
    const request = execute({ notifyWhenDone: { noteId: "note-1" } });

    // Then
    await expect(request).rejects.toThrow("결과 저장 실패");
    expect(await used()).toBe(0);
    expect(notifier.notices).toEqual([]);
  });

  it.each(["DECLINED", "UNDECIDED"] as const)(
    "완료 알림을 요청해도 전송 시점에 동의가 [%s]이면 녹음 정리를 환불하고 알리지 않는다",
    async (decision) => {
      // Given
      const { consentReader, aiGenerator, execute, used, notifier, quotaChargeRepository } =
        setup();
      consentReader.decision = decision;

      // When
      const failure = execute({ appVersion: "2.0.0", notifyWhenDone: NOTIFY_WHEN_DONE });

      // Then
      await expect(failure).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1311,
        details: { decision },
      });
      expect(aiGenerator.getCallCount()).toBe(0);
      expect(await used()).toBe(0);
      expect([...quotaChargeRepository.all]).toMatchObject([
        { status: "REFUNDED", refundReason: "FAILED" },
      ]);
      expect(notifier.notices).toEqual([]);
    },
  );

  it("AI 실패는 정확히 한 번 환불하고 원장에 사유를 남긴다", async () => {
    // Given
    const { aiGenerator, execute, used, quotaChargeRepository } = setup();
    aiGenerator.setInvalidResponse(createAiGenerationError("TIMEOUT"));

    // When
    const failure = execute();

    // Then
    await expect(failure).rejects.toMatchObject({
      errorCode: ErrorCode.AI_1301,
      details: { charged: false },
    });
    expect(await used()).toBe(0);
    expect([...quotaChargeRepository.all]).toEqual([
      expect.objectContaining({
        meter: "VOICE_NOTE",
        status: "REFUNDED",
        refundReason: "FAILED",
        reason: "voice-note-digest",
      }),
    ]);
  });

  it("같은 키의 재요청은 AI를 다시 부르지 않고 같은 결과를 주며 한 번만 차감한다", async () => {
    // Given
    const { aiGenerator, execute, used } = setup();
    aiGenerator.setRawResponse(digestDraft());
    const first = await execute();

    // When
    const second = await execute();

    // Then
    expect(second.keyPoints).toEqual(first.keyPoints);
    expect(aiGenerator.getCallCount()).toBe(1);
    expect(await used()).toBe(1);
  });

  it("같은 키로 문장이 다르면 AI_1318이다", async () => {
    // Given
    const { aiGenerator, execute } = setup();
    aiGenerator.setRawResponse(digestDraft());
    await execute();

    // When
    const failure = execute({ segments: [] });

    // Then
    await expect(failure).rejects.toMatchObject({ errorCode: ErrorCode.AI_1318 });
  });

  describe("앱이 떠난 뒤의 정리", () => {
    it.each([
      {
        name: "알림을 부탁하지 않았으면 결과를 만든 뒤라도 환불한다",
        notifyWhenDone: null,
        status: "REFUNDED",
        usedAfter: 0,
        noticeCount: 0,
      },
      {
        name: "알림을 부탁했으면 끝까지 정리해 확정하고 알린다",
        notifyWhenDone: NOTIFY_WHEN_DONE,
        status: "COMMITTED",
        usedAfter: 1,
        noticeCount: 1,
      },
    ])("$name", async ({ notifyWhenDone, status, usedAfter, noticeCount }) => {
      // Given
      const { aiGenerator, execute, used, notifier, quotaChargeRepository } = setup();
      const controller = new AbortController();
      aiGenerator.setRawResponse(digestDraft()).setDelay(AI_DELAY_MS);
      const settled = execute({ notifyWhenDone, signal: controller.signal }).catch(() => null);
      await vi.waitFor(() => expect(aiGenerator.getCallCount()).toBe(1));

      // When
      controller.abort();
      await settled;

      // Then
      expect(await used()).toBe(usedAfter);
      expect([...quotaChargeRepository.all]).toEqual([expect.objectContaining({ status })]);
      expect(notifier.notices).toHaveLength(noticeCount);
    });

    it("결과를 만든 뒤 떠나 환불된 요청은 AI 실패와 같은 AI_1301과 charged:false다", async () => {
      // Given
      const { aiGenerator, execute } = setup();
      aiGenerator.setRawResponse(digestDraft());

      // When
      const failure = execute({ signal: AbortSignal.abort() });

      // Then
      await expect(failure).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1301,
        details: { charged: false },
      });
    });

    it("환불된 요청을 같은 키로 다시 보내면 AI를 부르지 않고 기억한 결과로 한 번만 차감한다", async () => {
      // Given
      const { aiGenerator, execute, used } = setup();
      aiGenerator.setRawResponse(digestDraft());
      await execute({ signal: AbortSignal.abort() }).catch(() => null);

      // When
      const second = await execute();

      // Then
      expect(second).toMatchObject({ title: "주간 회의", charged: true });
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(await used()).toBe(1);
    });

    it("기억한 결과를 받기 전에 또 떠나면 환불하고 알림을 부탁한 재시도에서만 확정한다", async () => {
      // Given
      const { aiGenerator, execute, used, notifier } = setup();
      aiGenerator.setRawResponse(digestDraft());
      const first = await execute({ signal: AbortSignal.abort() }).catch((error: unknown) => error);

      // When
      const abandoned = await execute({ signal: AbortSignal.abort() }).catch(
        (error: unknown) => error,
      );
      const usedAfterLeaving = await used();
      const resumed = await execute({
        signal: AbortSignal.abort(),
        notifyWhenDone: NOTIFY_WHEN_DONE,
      });

      // Then
      for (const failure of [first, abandoned]) {
        expect(failure).toMatchObject({
          errorCode: ErrorCode.AI_1301,
          details: { charged: false },
        });
      }
      expect(usedAfterLeaving).toBe(0);
      expect(resumed).toMatchObject({ title: "주간 회의", charged: true });
      expect(await used()).toBe(1);
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(notifier.notices.map(({ noteId }) => noteId.value)).toEqual(["note-1"]);
    });

    it("떠난 뒤 환불에 실패하면 charged:false를 말하지 않는다", async () => {
      // Given
      const { aiGenerator, execute, quota } = setup();
      aiGenerator.setRawResponse(digestDraft());
      quota.refund = async () => false;

      // When
      const failure = execute({ signal: AbortSignal.abort() });

      // Then
      await expect(failure).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1301,
        details: undefined,
      });
    });
  });

  describe("정리 완료 알림", () => {
    it("처음 확정했을 때 녹음 id와 할 일 유무만 담아 한 번 보내고 재요청에는 보내지 않는다", async () => {
      // Given
      const { aiGenerator, execute, notifier, userId } = setup();
      aiGenerator.setRawResponse(digestDraft());

      // When
      await execute({ notifyWhenDone: NOTIFY_WHEN_DONE });
      await execute({ notifyWhenDone: NOTIFY_WHEN_DONE });

      // Then
      expect(
        notifier.notices.map((notice) => ({
          ...notice,
          userId: notice.userId.value,
          noteId: notice.noteId.value,
        })),
      ).toEqual([{ userId, locale: "ko", noteId: "note-1", hasTodo: true }]);
    });

    it("할 일을 찾지 못한 정리도 알리되 할 일이 없다고 넘긴다", async () => {
      // Given
      const { aiGenerator, execute, notifier } = setup();
      aiGenerator.setRawResponse(digestDraft({ todos: [] }));

      // When
      await execute({ notifyWhenDone: NOTIFY_WHEN_DONE });

      // Then
      expect(notifier.notices).toEqual([expect.objectContaining({ hasTodo: false })]);
    });

    it("결과를 잃어 다시 만든 정리는 또 알리지 않는다", async () => {
      // Given
      const { aiGenerator, execute, notifier, replay } = setup();
      aiGenerator.setRawResponse(digestDraft()).setRawResponse(digestDraft());
      await execute({ notifyWhenDone: NOTIFY_WHEN_DONE });
      replay.results.clear();

      // When
      await execute({ notifyWhenDone: NOTIFY_WHEN_DONE });

      // Then
      expect(aiGenerator.getCallCount()).toBe(2);
      expect(notifier.notices).toHaveLength(1);
    });

    it("실패한 정리는 환불하고 알리지 않는다", async () => {
      // Given
      const { aiGenerator, execute, notifier, used } = setup();
      aiGenerator.setInvalidResponse(createAiGenerationError("TIMEOUT"));

      // When
      const failure = execute({ notifyWhenDone: NOTIFY_WHEN_DONE });

      // Then
      await expect(failure).rejects.toMatchObject({ details: { charged: false } });
      expect(await used()).toBe(0);
      expect(notifier.notices).toEqual([]);
    });

    it("알림을 저장하지 못해도 정리는 성공하고 경고 로그를 남긴다", async () => {
      // Given
      const { aiGenerator, execute, notifier, logger, used } = setup();
      aiGenerator.setRawResponse(digestDraft());
      notifier.failWith(new Error("db down"));

      // When
      const response = await execute({ notifyWhenDone: NOTIFY_WHEN_DONE });

      // Then
      expect(response.charged).toBe(true);
      expect(await used()).toBe(1);
      expect(logger.messages).toContainEqual(
        expect.objectContaining({ event: "voice.note-digest.ready-notice.failed" }),
      );
    });
  });

  describe("같은 키의 동시·재요청", () => {
    it("처리 중이면 AI_1314로 답하고 AI·차감·알림은 한 번이다", async () => {
      // Given
      const { aiGenerator, execute, used, notifier } = setup();
      aiGenerator.setRawResponse(digestDraft()).setDelay(AI_DELAY_MS);
      const first = execute({ notifyWhenDone: NOTIFY_WHEN_DONE });
      await vi.waitFor(() => expect(aiGenerator.getCallCount()).toBe(1));

      // When
      const second = execute({ notifyWhenDone: NOTIFY_WHEN_DONE });

      // Then
      await expect(second).rejects.toMatchObject({ errorCode: ErrorCode.AI_1314 });
      await first;
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(await used()).toBe(1);
      expect(notifier.notices).toHaveLength(1);
    });

    it("말한 시각·알림 여부·앱 버전이 달라도 같은 요청으로 본다", async () => {
      // Given
      const { aiGenerator, execute, used } = setup();
      aiGenerator.setRawResponse(digestDraft());
      const first = await execute();

      // When
      const second = await execute({
        spokenAt: ACCESS_FIXTURE_NOW.subtract({ hours: 1 }),
        notifyWhenDone: NOTIFY_WHEN_DONE,
        appVersion: "2.0.0",
      });

      // Then
      expect(second.plan).toEqual(first.plan);
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(await used()).toBe(1);
    });

    it("확정 저장에 실패한 요청은 120초 뒤 같은 키로 이어받아 AI 없이 한 번만 차감한다", async () => {
      // Given
      const { aiGenerator, execute, used, clock, quota } = setup();
      const { commit } = quota;
      aiGenerator.setRawResponse(digestDraft());
      quota.commit = async () => false;
      const first = await execute();
      quota.commit = commit;
      clock.advanceBy({ milliseconds: QUOTA_RESERVATION_TAKEOVER_AFTER_MS });

      // When
      const second = await execute();

      // Then
      expect([first.charged, second.charged]).toEqual([false, true]);
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(await used()).toBe(1);
    });

    it("서버가 도중에 내려가 멈춘 예약은 재요청이 없으면 정리 작업이 한 번 돌려준다", async () => {
      // Given
      const { aiGenerator, execute, used, clock, quota, refundAbandonedReservations } = setup();
      aiGenerator.setRawResponse(digestDraft());
      quota.commit = async () => false;
      await execute();
      clock.advanceBy({ milliseconds: QUOTA_RESERVATION_TAKEOVER_AFTER_MS });

      // When
      await refundAbandonedReservations.execute();
      await refundAbandonedReservations.execute();

      // Then
      expect(await used()).toBe(0);
    });
  });

  describe("정리 도중 구독이 끝난 긴 녹음", () => {
    const longNote = { text: "가".repeat(maxCharacters.free + 1), segments: [] };

    it("앞서 받아 준 요청이면 AI를 다시 부르지 않고 결과를 주며 경보도 올리지 않는다", async () => {
      // Given
      const { aiGenerator, execute, used, users, userId, alert } = setup(PREMIUM);
      const durationSeconds = PLAN_CATALOG.VOICE_NOTE.perUse.maxSeconds.premium;
      aiGenerator.setRawResponse(digestDraft());
      await execute({ ...longNote, durationSeconds });
      users.set(userId, createAccessUserFixture(FREE));

      // When
      const second = await execute({ ...longNote, durationSeconds });

      // Then
      expect(second.charged).toBe(true);
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(await used()).toBe(1);
      expect(alert.alerts).toEqual([]);
    });

    it("잃은 결과를 다시 만드는 중에 또 보내면 길이로 막지 않고 처리 중(AI_1314)이라고 답한다", async () => {
      // Given
      const { aiGenerator, execute, replay, used, users, userId } = setup(PREMIUM);
      aiGenerator.setRawResponse(digestDraft()).setRawResponse(digestDraft());
      await execute(longNote);
      replay.results.clear();
      aiGenerator.setDelay(AI_DELAY_MS);
      const remaking = execute(longNote);
      await vi.waitFor(() => expect(aiGenerator.getCallCount()).toBe(2));
      users.set(userId, createAccessUserFixture(FREE));

      // When
      const asked = execute(longNote);

      // Then
      await expect(asked).rejects.toMatchObject({ errorCode: ErrorCode.AI_1314 });
      expect((await remaking).charged).toBe(true);
      expect(aiGenerator.getCallCount()).toBe(2);
      expect(await used()).toBe(1);
    });

    it.each([
      { name: "다른 키", overrides: { idempotencyKey: "key-2" } },
      { name: "같은 키의 다른 글", overrides: { text: "나".repeat(maxCharacters.free + 1) } },
    ])("[$name]면 지금 등급의 상한으로 막는다", async ({ overrides }) => {
      // Given
      const { aiGenerator, execute, used, users, userId } = setup(PREMIUM);
      aiGenerator.setRawResponse(digestDraft());
      await execute(longNote);
      users.set(userId, createAccessUserFixture(FREE));

      // When
      const rejected = execute({ ...longNote, ...overrides });

      // Then
      await expect(rejected).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1312,
        details: { charged: false },
      });
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(await used()).toBe(1);
    });
  });

  describe("등급별 글자 상한", () => {
    it.each([
      { tier: "FREE", input: FREE, limit: maxCharacters.free },
      { tier: "PREMIUM", input: PREMIUM, limit: maxCharacters.premium },
      { tier: "ADMIN", input: ADMIN, limit: maxCharacters.premium },
    ])("[$tier]은 [$limit]자까지 받고 넘으면 차감 전에 AI_1312다", async ({ input, limit }) => {
      // Given
      const { aiGenerator, execute, used } = setup(input);
      aiGenerator.setRawResponse(digestDraft());

      // When
      const accepted = await execute({ text: "가".repeat(limit), segments: [] });
      const rejected = execute({ text: "가".repeat(limit + 1), segments: [] });

      // Then
      expect(accepted.charged).toBe(true);
      await expect(rejected).rejects.toMatchObject({
        errorCode: ErrorCode.AI_1312,
        details: {
          charged: false,
          characterCount: limit + 1,
          maxCharacters: limit,
          featureQuota: expect.objectContaining({ feature: "VOICE_NOTE" }),
        },
      });
      expect(aiGenerator.getCallCount()).toBe(1);
      expect(await used()).toBe(1);
    });

    it("이스케이프로 프롬프트가 길어지는 전사는 입력 상한 전에 AI_1312로 막는다", async () => {
      // Given
      const { aiGenerator, execute, used } = setup(PREMIUM);
      const text = "<".repeat(Math.ceil(maxCharacters.premium / 6) + 1);

      // When
      const rejected = execute({ text, segments: [] });

      // Then
      await expect(rejected).rejects.toMatchObject({ errorCode: ErrorCode.AI_1312 });
      expect(aiGenerator.getCallCount()).toBe(0);
      expect(await used()).toBe(0);
    });
  });

  describe("등급별 횟수 한도", () => {
    it.each([
      { tier: "FREE", input: FREE, count: PLAN_CATALOG.VOICE_NOTE.free, blocked: true },
      { tier: "PREMIUM", input: PREMIUM, count: PLAN_CATALOG.VOICE_NOTE.free, blocked: false },
      {
        tier: "PREMIUM 공정 사용 상한",
        input: PREMIUM,
        count: PLAN_CATALOG.VOICE_NOTE.fairUse.premium,
        blocked: true,
      },
      {
        tier: "ADMIN 공정 사용 상한",
        input: ADMIN,
        count: PLAN_CATALOG.VOICE_NOTE.fairUse.premium,
        blocked: true,
      },
    ])("$tier: [$count]회 쓴 뒤 막힘=$blocked", async ({ input, count, blocked }) => {
      // Given
      const { aiGenerator, execute, quotaUsageRepository, userId } = setup(input);
      quotaUsageRepository.setUsage({
        userId,
        meter: "VOICE_NOTE",
        periodKey: "2026-M04",
        used: count,
      });
      aiGenerator.setRawResponse(digestDraft());

      // When
      const outcome = execute();

      // Then
      if (blocked) {
        await expect(outcome).rejects.toMatchObject({
          errorCode: ErrorCode.AI_1313,
          details: { charged: false },
        });
        expect(aiGenerator.getCallCount()).toBe(0);
      } else {
        await expect(outcome).resolves.toMatchObject({ charged: true });
      }
    });
  });

  it("로그에 전사와 요약을 남기지 않고 길이와 개수만 남긴다", async () => {
    // Given
    const { aiGenerator, execute, logger } = setup();
    aiGenerator.setRawResponse(
      digestDraft({ summary: "비밀 요약", todos: [todoActionDraft({ title: "비밀 제목" })] }),
    );

    // When
    await execute({ text: "비밀 전사" });

    // Then
    expect(JSON.stringify(logger.messages)).not.toContain("비밀");
    expect(logger.messages).toContainEqual(
      expect.objectContaining({
        event: "voice.note-digest.completed",
        segmentCount: 2,
        durationSeconds: 60,
        todoCount: 1,
      }),
    );
  });
});
