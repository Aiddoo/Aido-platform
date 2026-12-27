import { getFirstLineInset, getTextVariables } from './text-metrics';

describe('getTextVariables', () => {
  it('보통 크기면 global.css의 값을 그대로 쓴다', () => {
    // Given
    const fontScale = 'medium';

    // When
    const variables = getTextVariables(fontScale);

    // Then
    expect(variables).toEqual({});
  });

  it.each([
    { fontScale: 'xsmall', body: [14, 20], caption: [12, 17] },
    { fontScale: 'small', body: [15, 21], caption: [13, 18] },
    { fontScale: 'large', body: [16, 23], caption: [14, 20] },
    { fontScale: 'xlarge', body: [17, 24], caption: [15, 21] },
  ] as const)(
    '$fontScale이면 본문과 캡션의 크기와 줄 높이가 함께 바뀐다',
    ({ fontScale, body, caption }) => {
      // Given
      const [bodyFontSize, bodyLineHeight] = body;
      const [captionFontSize, captionLineHeight] = caption;

      // When
      const variables = getTextVariables(fontScale);

      // Then
      expect(variables).toMatchObject({
        '--text-b3': bodyFontSize,
        '--text-b3--line-height': bodyLineHeight,
        '--text-e1': captionFontSize,
        '--text-e1--line-height': captionLineHeight,
      });
    },
  );

  it('이미 큰 글자는 설정과 무관하게 그대로다', () => {
    // Given
    const fontScale = 'xlarge';

    // When
    const variables = getTextVariables(fontScale);

    // Then
    expect(variables).toMatchObject({ '--text-display': 96, '--text-h1': 32 });
  });
});

describe('getFirstLineInset', () => {
  it.each([
    { name: '첫 줄이 줄 가운데에 오게 남은 높이를 반으로 나눈다', lineHeight: 24, expected: 11 },
    { name: '큰 글자가 첫 줄 높이를 넘으면 여백이 없다', lineHeight: 60, expected: 0 },
  ])('$name', ({ lineHeight, expected }) => {
    // When
    const inset = getFirstLineInset(46, lineHeight);

    // Then
    expect(inset).toBe(expected);
  });
});
