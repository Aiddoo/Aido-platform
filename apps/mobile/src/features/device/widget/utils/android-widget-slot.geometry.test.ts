import { getAndroidWidgetCard, getAndroidWidgetSlotSize } from './android-widget-slot.geometry';

describe('getAndroidWidgetSlotSize', () => {
  it.each([
    { title: '폭이 NaN·높이가 0이면 작은 카드 디자인 크기로 그린다', width: NaN, height: 0 },
    { title: '음수 크기도 디자인 크기로 그린다', width: -1, height: -1 },
  ])('$title', ({ width, height }) => {
    // When
    const size = getAndroidWidgetSlotSize({ width, height }, 'small');

    // Then
    expect(size).toEqual({ width: 160, height: 160 });
  });

  it('런처가 준 크기가 있으면 그대로 쓴다', () => {
    // When
    const size = getAndroidWidgetSlotSize({ width: 374, height: 420 }, 'large');

    // Then
    expect(size).toEqual({ width: 374, height: 420 });
  });
});

describe('getAndroidWidgetCard', () => {
  it('디자인 크기보다 큰 칸에서도 글자와 여백은 키우지 않는다', () => {
    // When
    const card = getAndroidWidgetCard({ width: 374, height: 420, fontScale: 1 }, 'large');

    // Then
    expect(card.scale).toBe(1);
  });

  it.each([
    { fontScale: 0.85, textScale: 1, isLargeText: false },
    { fontScale: 1.1, textScale: 1.1, isLargeText: false },
    { fontScale: 1.15, textScale: 1.15, isLargeText: true },
    { fontScale: 2, textScale: 1.25, isLargeText: true },
  ])(
    '글자 배율 $fontScale은 $textScale로 그리고 줄을 줄이는지는 $isLargeText다',
    ({ fontScale, textScale, isLargeText }) => {
      // When
      const card = getAndroidWidgetCard({ width: 340, height: 160, fontScale }, 'medium');

      // Then
      expect(card).toMatchObject({ textScale, isLargeText });
    },
  );
});
