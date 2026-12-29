import { RELEASE_ID } from '@src/shared/constants/release-id';

import { whatsNewParamsSchema } from './whats-new-params.schema';

describe('whatsNewParamsSchema', () => {
  it('잘못된 출시와 들어온 곳은 최신 출시와 메뉴로 읽는다', () => {
    // When
    const result = whatsNewParamsSchema.parse({ releaseId: '0.0.1', source: 'unknown' });

    // Then
    expect(result).toEqual({ releaseId: RELEASE_ID.v2_0_0, source: 'mypage' });
  });

  it('값이 없어도 최신 출시를 연다', () => {
    // When
    const result = whatsNewParamsSchema.parse({});

    // Then
    expect(result.releaseId).toBe(RELEASE_ID.v2_0_0);
  });

  it('있는 출시와 들어온 곳은 그대로 읽는다', () => {
    // When
    const result = whatsNewParamsSchema.parse({ releaseId: '1.19.0', source: 'feed_reentry' });

    // Then
    expect(result).toEqual({ releaseId: RELEASE_ID.v1_19_0, source: 'feed_reentry' });
  });

  it.each(['1.14.0', '1.15.0', '1.16.0', '1.17.0', '1.18.0'])(
    '지운 %s 소개로 남은 링크는 최신 소개를 연다',
    (releaseId) => {
      // When
      const result = whatsNewParamsSchema.parse({ releaseId, source: 'mypage' });

      // Then
      expect(result.releaseId).toBe(RELEASE_ID.v2_0_0);
    },
  );
});
