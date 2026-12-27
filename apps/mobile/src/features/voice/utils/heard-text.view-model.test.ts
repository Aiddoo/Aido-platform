import { getHeardTextRuns } from './heard-text.view-model';

const TEXT = '내일 오후 3시 치과';

describe('getHeardTextRuns', () => {
  it.each([
    ['읽은 것이 없으면 한 덩어리다', [], [{ text: TEXT }]],
    [
      '앞에서 읽은 날짜와 시각만 표시한다',
      [
        { start: 0, end: 2, text: '내일' },
        { start: 3, end: 8, text: '오후 3시' },
      ],
      [
        { text: '내일', isHighlighted: true },
        { text: ' ' },
        { text: '오후 3시', isHighlighted: true },
        { text: ' 치과' },
      ],
    ],
    [
      '끝에서 읽으면 뒤에 빈 조각을 남기지 않는다',
      [{ start: 9, end: 11, text: '치과' }],
      [{ text: '내일 오후 3시 ' }, { text: '치과', isHighlighted: true }],
    ],
  ])('%s', (_name, spans, expected) => {
    // When
    const runs = getHeardTextRuns(TEXT, spans);

    // Then
    expect(runs).toEqual(expected);
  });
});
