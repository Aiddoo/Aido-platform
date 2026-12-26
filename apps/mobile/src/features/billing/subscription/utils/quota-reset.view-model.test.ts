import { toInstant } from '@src/shared/date/instant';

import { getQuotaResetDay } from './quota-reset.view-model';

const SEOUL = 'Asia/Seoul';
const LOS_ANGELES = 'America/Los_Angeles';
// 2026년 12월 1일 00:00 KST, 로스앤젤레스는 11월 30일 07:00이다
const RESETS_AT = toInstant('2026-11-30T15:00:00.000Z');

describe('getQuotaResetDay', () => {
  it.each([
    ['초기화 하루 전 서울은 내일', '2026-11-30T03:00:00Z', SEOUL, 'tomorrow'],
    ['초기화 이틀 전 서울은 날짜로 적는 날', '2026-11-29T03:00:00Z', SEOUL, 'later'],
    [
      '같은 초기화가 로스앤젤레스에서 오늘 안이면 오늘',
      '2026-11-30T09:00:00Z',
      LOS_ANGELES,
      'today',
    ],
  ])('%s이다', (_case, now, timezone, expected) => {
    // When
    const day = getQuotaResetDay(RESETS_AT, { now: toInstant(now), timezone });

    // Then
    expect(day).toBe(expected);
  });
});
