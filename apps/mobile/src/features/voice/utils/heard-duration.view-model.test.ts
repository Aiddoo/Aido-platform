import { getHeardDuration } from './heard-duration.view-model';

describe('getHeardDuration', () => {
  it.each([
    [0, { unit: 'seconds', seconds: 1 }],
    [59_999, { unit: 'seconds', seconds: 59 }],
    [60_000, { unit: 'minutes', minutes: 1 }],
    [61_000, { unit: 'minutesSeconds', minutes: 1, seconds: 1 }],
    [1_800_000, { unit: 'minutes', minutes: 30 }],
  ])('%i밀리초', (durationMs, expected) => {
    // When
    const duration = getHeardDuration(durationMs);

    // Then
    expect(duration).toEqual(expected);
  });
});
