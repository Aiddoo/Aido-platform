import { ErrorCode } from '@aido/api/errors';
import { NetworkError, ParseError, ServerError, TimeoutError } from '@src/shared/errors';
import { createApiError } from '@src/testing/core';

import { type FirstReportFailure, getFirstReportFailure } from './report.error';

const AI_PROVIDER_DOWN = new ServerError(503, {
  serverCode: ErrorCode.AI_1301,
  details: null,
  requestId: null,
  request: null,
});

describe('getFirstReportFailure', () => {
  it.each<[string, unknown, FirstReportFailure]>([
    ['지난주에 할 일이 없음', createApiError(ErrorCode.AI_1319), 'noTodosLastWeek'],
    ['AI 동의가 없음', createApiError(ErrorCode.AI_1311), 'consentRequired'],
    ['AI가 답을 다 쓰지 못함', createApiError(ErrorCode.AI_1302), 'aiFailed'],
    ['AI 요청이 몰림', createApiError(ErrorCode.AI_1310), 'aiUnavailable'],
    ['AI 업체 장애', AI_PROVIDER_DOWN, 'aiUnavailable'],
    ['게이트웨이 시간 초과', new ServerError(504), 'unconfirmed'],
    ['앱의 시간 초과', new TimeoutError(), 'unconfirmed'],
    ['연결 끊김', new NetworkError(), 'unconfirmed'],
    ['계약과 다른 응답', new ParseError(), 'unknown'],
    ['그 밖의 거절', createApiError(ErrorCode.SYS_0002), 'unknown'],
  ])('%s', (_label, error, expected) => {
    // When
    const failure = getFirstReportFailure(error);

    // Then
    expect(failure).toBe(expected);
  });
});
