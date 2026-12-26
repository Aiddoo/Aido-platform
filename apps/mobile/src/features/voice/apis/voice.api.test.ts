import { toInstant } from '@src/shared/date/instant';
import { ParseError } from '@src/shared/errors/infra-error';
import { createHttpClientStub } from '@src/testing/core';

import { VoiceApi } from './voice.api';

const SPOKEN_AT = toInstant('2026-11-05T03:00:00.000Z');
const quickPlanDto = {
  plan: { actions: [], omittedTodoCount: 0 },
  featureQuota: null,
  charged: false,
};

describe('VoiceApi', () => {
  let httpClient: ReturnType<typeof createHttpClientStub>;
  let api: VoiceApi;

  beforeEach(() => {
    httpClient = createHttpClientStub();
    api = new VoiceApi(httpClient);
  });

  it('빠른 계획은 말한 때와 Idempotency-Key 헤더를 함께 보내고 한도가 없어도 결과를 돌려준다', async () => {
    // Given
    httpClient.post.mockResolvedValue({ ok: true, value: quickPlanDto });

    // When
    const result = await api.createQuickPlan(
      { text: '장보기', source: 'quick-voice', spokenAt: SPOKEN_AT },
      'key-1',
    );

    // Then
    expect(httpClient.post).toHaveBeenCalledWith(
      'v1/quick-plans',
      { text: '장보기', source: 'VOICE', spokenAt: SPOKEN_AT },
      expect.objectContaining({ headers: { 'Idempotency-Key': 'key-1' } }),
    );
    expect(result).toMatchObject({ ok: true, value: { featureQuota: null, isCharged: false } });
  });

  it('응답이 계약과 다르면 ParseError를 던진다', async () => {
    // Given
    httpClient.post.mockResolvedValue({ ok: true, value: { plan: 1 } });

    // When
    const result = api.createQuickPlan(
      { text: '장보기', source: 'quick-text', spokenAt: SPOKEN_AT },
      'key-1',
    );

    // Then
    await expect(result).rejects.toThrow(ParseError);
    await expect(result).rejects.toThrow('Invalid createQuickPlan response');
  });
});
