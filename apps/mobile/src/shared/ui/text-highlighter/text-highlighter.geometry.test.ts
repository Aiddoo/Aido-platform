import { findHighlightSegments, mergeAdjacentRanges } from './text-highlighter.geometry';

const firstLine = { text: '케이크 가게에 12월 ', x: 0, y: 0, height: 28 };
const secondLine = { text: '25일 전화', x: 0, y: 28, height: 28 };

describe('mergeAdjacentRanges', () => {
  it.each([
    ['공백만 있으면 잇는다', '내일 3시 회의', [{ start: 0, end: 5 }]],
    [
      '다른 글이 있으면 나눈다',
      '내일은3시 회의',
      [
        { start: 0, end: 2 },
        { start: 3, end: 5 },
      ],
    ],
  ])('두 글 사이에 %s', (_case, text, expected) => {
    // When
    const merged = mergeAdjacentRanges(text, [
      { start: 0, end: 2 },
      { start: 3, end: 5 },
    ]);

    // Then
    expect(merged).toEqual(expected);
  });

  it('빈 글은 칠하지 않는다', () => {
    // When
    const merged = mergeAdjacentRanges('회의 내일', [{ start: 3, end: 0 }]);

    // Then
    expect(merged).toEqual([]);
  });
});

describe('findHighlightSegments', () => {
  it('한 줄 안의 글은 줄 처음부터 그 글 끝까지를 함께 준다', () => {
    // When
    const segments = findHighlightSegments([firstLine], [{ start: 4, end: 7 }]);

    // Then
    expect(segments).toEqual([
      { key: '0-0', line: firstLine, text: '가게에', textFromLineStart: '케이크 가게에' },
    ]);
  });

  it('줄이 바뀌는 글은 줄마다 나누고 줄 끝 공백은 칠하지 않는다', () => {
    // When
    const segments = findHighlightSegments([firstLine, secondLine], [{ start: 8, end: 15 }]);

    // Then
    expect(segments).toEqual([
      { key: '0-0', line: firstLine, text: '12월', textFromLineStart: '케이크 가게에 12월' },
      { key: '0-1', line: secondLine, text: '25일', textFromLineStart: '25일' },
    ]);
  });

  it('아직 그려지지 않은 줄의 글은 건너뛴다', () => {
    // When
    const segments = findHighlightSegments([firstLine], [{ start: 12, end: 15 }]);

    // Then
    expect(segments).toEqual([]);
  });
});
