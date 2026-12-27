import { PurchaseOriginPolicy } from './purchase-origin.model';

describe('PurchaseOriginPolicy', () => {
  describe('findResumableFeature', () => {
    it.each([
      ['녹음이 막혀서 왔으면 녹음을 잇는다', 'VOICE_NOTE', true, 'VOICE_NOTE'],
      ['막힌 기능을 단 링크로 바로 왔으면 이을 일이 없다', 'VOICE_NOTE', false, null],
      ['둘러보다 왔으면 이을 일이 없다', null, true, null],
      ['링크로 둘러보러 왔으면 이을 일이 없다', null, false, null],
    ] as const)('%s', (_case, blockedFeature, canReturn, expected) => {
      // Given
      const origin = { blockedFeature, canReturn };

      // When
      const feature = PurchaseOriginPolicy.findResumableFeature(origin);

      // Then
      expect(feature).toBe(expected);
    });
  });
});
