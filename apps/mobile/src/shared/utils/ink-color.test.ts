import { getInkColor } from './ink-color';

describe('getInkColor', () => {
  it.each([
    { title: '앱의 기본 주황', color: '#FF6B43', expected: '#ffffff' },
    { title: '검정', color: '#000000', expected: '#ffffff' },
    { title: '연분홍', color: '#FFB3B3', expected: 'rgb(77, 54, 54)' },
    { title: '노랑', color: '#FCC419', expected: 'rgb(76, 59, 8)' },
    { title: '흰색', color: '#ffffff', expected: 'rgb(77, 77, 77)' },
    { title: '읽지 못하는 값', color: 'red', expected: '#ffffff' },
  ])('$title 위의 그림은 $expected다', ({ color, expected }) => {
    // When
    const inkColor = getInkColor(color);

    // Then
    expect(inkColor).toBe(expected);
  });
});
