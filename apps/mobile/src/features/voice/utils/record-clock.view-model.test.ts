import { findRecordTimeLeft } from './record-clock.view-model';

const LIMIT_MS = 180_000;

describe('findRecordTimeLeft', () => {
  it.each([
    ['막 시작하면 한도 그대로다', 0, { type: 'remaining', remainingMs: 180_000 }],
    ['초가 다 지나기 전에는 줄지 않는다', 999, { type: 'remaining', remainingMs: 180_000 }],
    ['10초보다 많이 남았다', 169_999, { type: 'remaining', remainingMs: 11_000 }],
    ['딱 10초 남았다', 170_000, { type: 'ends-soon', seconds: 10 }],
    ['다 썼다', 180_500, { type: 'ends-soon', seconds: 0 }],
  ])('%s', (_name, elapsedMs, expected) => {
    // When
    const left = findRecordTimeLeft(elapsedMs, LIMIT_MS);

    // Then
    expect(left).toEqual(expected);
  });

  it('한 번의 길이에 끝이 없으면 남은 시간이 없다', () => {
    // When
    const left = findRecordTimeLeft(1_000, null);

    // Then
    expect(left).toBeNull();
  });
});
