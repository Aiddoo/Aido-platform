import { plannedMemoActionSchema, quickPlanResponseSchema } from '@aido/api/contracts/voice/v1';
import { ok } from '@src/core/errors/result';
import { toInstant } from '@src/shared/date/instant';
import { ParseError } from '@src/shared/errors/infra-error';
import { createHttpClientStub, createTestDi } from '@src/testing/core';

import { createSpokenVoiceNote } from '../__tests__/voice-note.fixtures';
import { createVoiceNoteDigestDto } from '../__tests__/voice.fixtures';
import type { CreateQuickPlanInput } from '../schemas/quick-plan-request.schema';
import { toVoiceNoteDigestInput } from './voice-plan.mapper';
import type { VoiceApi } from './voice.api';

const SPOKEN_AT = toInstant('2026-11-05T03:00:00.000Z');
const quickPlanInput: CreateQuickPlanInput = {
  text: '장보기',
  source: 'quick-voice',
  spokenAt: SPOKEN_AT,
};
const quickPlanDto = quickPlanResponseSchema.parse({
  plan: { actions: [], omittedTodoCount: 0 },
  featureQuota: null,
  charged: false,
});
const memoDto = plannedMemoActionSchema.parse({
  type: 'CREATE_MEMO',
  key: 'm1',
  title: '회의',
  content: '다음 주에 만나요',
});

describe('VoiceApi', () => {
  let httpClient: ReturnType<typeof createHttpClientStub>;
  let api: VoiceApi;

  beforeEach(() => {
    httpClient = createHttpClientStub();
    api = createTestDi({ ports: { httpClient } }).voiceApi;
  });

  it('빠른 계획은 말한 때와 요청 키, 취소 신호, 지정한 대기 시간을 함께 보낸다', async () => {
    // Given
    const { signal } = new AbortController();
    const plan = { actions: [{ type: 'SEND_EMAIL' }], omittedTodoCount: 0 };
    httpClient.post.mockResolvedValue(ok({ ...quickPlanDto, plan }));

    // When
    const result = await api.createQuickPlan(quickPlanInput, 'key-1', { signal, timeoutMs: 5000 });

    // Then
    expect(httpClient.post).toHaveBeenCalledWith(
      'v1/quick-plans',
      { text: '장보기', source: 'VOICE', spokenAt: SPOKEN_AT },
      { headers: { 'Idempotency-Key': 'key-1' }, signal, timeout: 5000 },
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        plan: { planId: 'key-1', source: 'quick-voice', actions: [] },
        featureQuota: null,
        isCharged: false,
      },
    });
  });

  it('녹음 정리는 요청 키와 취소 신호를 넘기고 모르는 행동이 섞여도 요약과 메모를 남긴다', async () => {
    // Given
    const { signal } = new AbortController();
    const input = toVoiceNoteDigestInput(createSpokenVoiceNote());
    const dto = createVoiceNoteDigestDto();
    httpClient.post.mockResolvedValue(
      ok({ ...dto, plan: { actions: [{ type: 'SEND_EMAIL' }, memoDto], omittedTodoCount: 1 } }),
    );

    // When
    const result = await api.createVoiceNoteDigest(input, 'digest-1', signal);

    // Then
    expect(httpClient.post).toHaveBeenCalledWith('v1/voice-notes/digest', input, {
      headers: { 'Idempotency-Key': 'digest-1' },
      signal,
      timeout: 60_000,
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        summary: dto.summary,
        plan: {
          planId: 'digest-1',
          source: 'voice-note',
          actions: [{ type: 'create-memo', actionId: 'm1', content: memoDto.content }],
          omittedTodoCount: 1,
        },
      },
    });
  });

  it.each([
    {
      method: 'createQuickPlan',
      response: quickPlanDto,
      send: (voiceApi: VoiceApi) => voiceApi.createQuickPlan(quickPlanInput, 'key-1'),
    },
    {
      method: 'createVoiceNoteDigest',
      response: createVoiceNoteDigestDto(),
      send: (voiceApi: VoiceApi) =>
        voiceApi.createVoiceNoteDigest(toVoiceNoteDigestInput(createSpokenVoiceNote()), 'digest-1'),
    },
  ])(
    '$method 응답의 아는 행동에 필수 칸이 없으면 ParseError를 던진다',
    async ({ method, response, send }) => {
      // Given
      const plan = { actions: [{ type: 'CREATE_TODO', key: 't1' }], omittedTodoCount: 0 };
      httpClient.post.mockResolvedValue(ok({ ...response, plan }));

      // When
      const result = send(api);

      // Then
      await expect(result).rejects.toThrow(ParseError);
      await expect(result).rejects.toThrow(`Invalid ${method} response`);
    },
  );

  it('행동을 읽다가 발생한 검증 외 오류는 원래 오류로 전달한다', async () => {
    // Given
    const error = new TypeError('행동을 읽을 수 없습니다');
    const action = Object.defineProperty({ ...memoDto }, 'content', {
      get() {
        throw error;
      },
    });
    httpClient.post.mockResolvedValue(
      ok({ ...quickPlanDto, plan: { actions: [action], omittedTodoCount: 0 } }),
    );

    // When
    const result = api.createQuickPlan(quickPlanInput, 'key-1');

    // Then
    await expect(result).rejects.toBe(error);
  });
});
