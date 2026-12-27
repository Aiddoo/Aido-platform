import type { ErrorCodeType } from '@aido/api/errors';
import { NetworkError, ParseError, ServerError, TimeoutError } from '@src/shared/errors';
import { createApiError } from '@src/testing/core';

import { canRetryPlanFailure, getVoicePlanFailure, toDigestFailure } from './voice.error';

describe('getVoicePlanFailure', () => {
  const serverError = (serverCode: ErrorCodeType | null) =>
    new ServerError(503, { serverCode, details: null, requestId: null, request: null });

  it.each([
    { name: '연결 끊김', error: new NetworkError(), cause: 'network' },
    { name: '응답 시간 초과', error: new TimeoutError(), cause: 'network' },
    { name: 'AI 업체 장애(503 AI_1301)', error: serverError('AI_1301'), cause: 'ai-unavailable' },
    { name: 'DB 과부하(503 SYS_0005)', error: serverError('SYS_0005'), cause: 'unknown' },
    { name: '코드 없는 5xx', error: serverError(null), cause: 'unknown' },
    { name: '계약과 다른 응답', error: new ParseError(), cause: 'unknown' },
    {
      name: 'AI 동의 필요',
      error: createApiError('AI_1311', { message: '' }),
      cause: 'consent-required',
    },
    {
      name: '월 한도',
      error: createApiError('AI_1303', { message: '', status: 403 }),
      cause: 'limit',
    },
    { name: '일 한도', error: createApiError('AI_1313', { message: '' }), cause: 'limit' },
    {
      name: '너무 긴 글',
      error: createApiError('AI_1312', { message: '', status: 413 }),
      cause: 'too-long',
    },
    { name: '처리 중', error: createApiError('AI_1314', { message: '' }), cause: 'in-progress' },
    { name: '카테고리 거절', error: createApiError('AI_1315', { message: '' }), cause: 'rejected' },
    {
      name: '같은 키 다른 내용',
      error: createApiError('AI_1318', { message: '', status: 409 }),
      cause: 'key-conflict',
    },
    {
      name: '메모 개수 한도',
      error: createApiError('MEMO_2003', { message: '' }),
      cause: 'memo-limit',
    },
    {
      name: 'AI 결과 거절',
      error: createApiError('AI_1302', { message: '' }),
      cause: 'ai-unavailable',
    },
    {
      name: 'AI 요청 한도',
      error: createApiError('AI_1310', { message: '' }),
      cause: 'ai-unavailable',
    },
    {
      name: '모르는 4xx',
      error: createApiError('SYS_0001', { message: '', status: 400 }),
      cause: 'unknown',
    },
  ] as const)('$name은 $cause로 안내한다', ({ error, cause }) => {
    // When
    const result = getVoicePlanFailure(error);

    // Then
    expect(result).toBe(cause);
  });
});

describe('canRetryPlanFailure', () => {
  it('너무 긴 글은 다시 보내도 소용없다', () => {
    // When
    const result = canRetryPlanFailure('too-long');

    // Then
    expect(result).toBe(false);
  });

  it('네트워크 실패는 다시 보낼 수 있다', () => {
    // When
    const result = canRetryPlanFailure('network');

    // Then
    expect(result).toBe(true);
  });
});

describe('toDigestFailure', () => {
  const notCharged = { charged: false };
  const serverError = (
    serverCode: ErrorCodeType | null,
    details: Record<string, unknown> | null = null,
  ) => new ServerError(503, { serverCode, details, requestId: null, request: null });
  const unfinished = { type: 'unfinished' } as const;
  const failed = { type: 'refused', reason: 'ai' } as const;

  it.each([
    { name: '답 없음', error: new NetworkError(), expected: unfinished },
    { name: '시간 초과', error: new TimeoutError(), expected: unfinished },
    {
      name: '아직 만드는 중(차감 안 함이 함께 와도)',
      error: createApiError('AI_1314', { details: notCharged }),
      expected: unfinished,
    },
    { name: 'AI 코드가 없는 5xx', error: serverError(null), expected: unfinished },
    { name: '환불을 말하지 않은 AI 장애', error: serverError('AI_1301'), expected: unfinished },
    { name: '환불한 AI 장애', error: serverError('AI_1301', notCharged), expected: failed },
    {
      name: '환불한 AI 결과 거절',
      error: createApiError('AI_1302', { details: notCharged }),
      expected: failed,
    },
    {
      name: '환불한 AI 요청 한도',
      error: createApiError('AI_1310', { details: notCharged }),
      expected: failed,
    },
    { name: '환불을 말하지 않은 AI 거절', error: createApiError('AI_1302'), expected: unfinished },
    {
      name: '녹음 횟수 없음',
      error: createApiError('AI_1313'),
      expected: { type: 'refused', reason: 'quota' },
    },
    {
      name: '동의 필요',
      error: createApiError('AI_1311'),
      expected: { type: 'refused', reason: 'consent' },
    },
    {
      name: '요금제보다 긴 글',
      error: createApiError('AI_1312', { details: notCharged }),
      expected: { type: 'refused', reason: 'too-long' },
    },
    {
      name: '모르는 키(차감 안 함이 함께 와도)',
      error: createApiError('AI_1318', { details: notCharged }),
      expected: { type: 'stale-key' },
    },
    {
      name: '너무 자주 물음',
      error: createApiError('SYS_0001', { status: 429, retryAfterMs: 30_000 }),
      expected: { type: 'rate-limited', retryAfterMs: 30_000 },
    },
    { name: '세션 만료', error: createApiError('SYS_0001', { status: 401 }), expected: unfinished },
    { name: '읽지 못한 답', error: new ParseError(), expected: failed },
    { name: '그 밖의 4xx', error: createApiError('SYS_0001', { status: 400 }), expected: failed },
  ])('$name', ({ error, expected }) => {
    // When
    const failure = toDigestFailure(error);

    // Then
    expect(failure).toEqual(expected);
  });
});
