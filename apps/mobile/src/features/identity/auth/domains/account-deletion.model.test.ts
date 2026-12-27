import { toInstant } from '@src/shared/date/instant';
import { toDateKey } from '@src/shared/date/zoned';

import { getLastRestorableAt } from './account-deletion.model';

describe('getLastRestorableAt', () => {
  it('탈퇴한 순간부터 30일이 꽉 차기 바로 앞이다', () => {
    // Given
    const deletedAt = toInstant('2026-12-26T01:00:00.000Z');

    // When
    const lastRestorableAt = getLastRestorableAt(deletedAt);

    // Then
    expect(lastRestorableAt).toBe('2027-01-25T00:59:59.999Z');
  });

  it.each([
    [
      '자정에 탈퇴하면 꽉 찬 날은 하루도 되돌릴 수 없어 그 전날이다',
      '2026-12-25T15:00:00.000Z',
      '2027-01-24',
    ],
    [
      '자정을 막 넘겨 탈퇴하면 그날 자정 직후까지 되돌릴 수 있다',
      '2026-12-25T15:00:00.001Z',
      '2027-01-25',
    ],
  ])('서울에서 %s', (_name, deletedAt, expected) => {
    // When
    const lastRestorableAt = getLastRestorableAt(toInstant(deletedAt));

    // Then
    expect(toDateKey(lastRestorableAt, 'Asia/Seoul')).toBe(expected);
  });

  it('같은 순간에 탈퇴해도 마지막 날짜는 사용자 시간대로 읽는다', () => {
    // Given
    const lastRestorableAt = getLastRestorableAt(toInstant('2026-12-26T01:00:00.000Z'));

    // When
    const dateKeys = ['Asia/Seoul', 'America/Los_Angeles'].map((timezone) =>
      toDateKey(lastRestorableAt, timezone),
    );

    // Then
    expect(dateKeys).toEqual(['2027-01-25', '2027-01-24']);
  });
});
