import { toInstant } from '@src/shared/date/instant';

import { getDigestStage } from './digest-stage.view-model';

const SENT_AT = toInstant('2026-12-25T00:00:00.000Z');

describe('getDigestStage', () => {
  it.each([
    ['막 보냈다', '2026-12-25T00:00:00.000Z', 'keyPoints'],
    ['15초 직전', '2026-12-25T00:00:14.999Z', 'keyPoints'],
    ['15초', '2026-12-25T00:00:15.000Z', 'todos'],
    ['125초 직전', '2026-12-25T00:02:04.999Z', 'todos'],
    ['125초', '2026-12-25T00:02:05.000Z', 'slow'],
  ])('%s', (_name, now, expected) => {
    // When
    const stage = getDigestStage(SENT_AT, toInstant(now));

    // Then
    expect(stage).toBe(expected);
  });
});
