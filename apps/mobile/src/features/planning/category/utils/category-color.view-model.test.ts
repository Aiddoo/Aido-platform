import { hexColorRegex } from '@aido/api/vocabulary';
import { range } from 'es-toolkit';

import {
  CATEGORY_HUE_MAX,
  getCategoryHexColor,
  getCategoryHueTone,
} from './category-color.view-model';

describe('getCategoryHexColor', () => {
  it.each([
    { hue: 0, tone: 0, expected: '#FFBBCF' },
    { hue: 0, tone: 1, expected: '#C70869' },
    { hue: 120, tone: 0.5, expected: '#92AC0D' },
    { hue: 240, tone: 0.5, expected: '#05A9F6' },
  ])('색 $hue도에 진하기 $tone이면 $expected다', ({ hue, tone, expected }) => {
    // When
    const color = getCategoryHexColor({ hue, tone });

    // Then
    expect(color).toBe(expected);
  });

  it('막대 어디에 두어도 서버가 받는 대문자 HEX다', () => {
    // Given
    const hueTones = range(0, CATEGORY_HUE_MAX + 1, 15).flatMap((hue) =>
      [0, 0.5, 1].map((tone) => ({ hue, tone })),
    );

    // When
    const colors = hueTones.map(getCategoryHexColor);

    // Then
    expect(
      colors.filter((color) => !hexColorRegex.test(color) || color !== color.toUpperCase()),
    ).toEqual([]);
  });
});

describe('getCategoryHueTone', () => {
  it('막대로 고른 색을 다시 열면 고른 자리에서 시작한다', () => {
    // When
    const { hue, tone } = getCategoryHueTone(getCategoryHexColor({ hue: 240, tone: 0.5 }));

    // Then
    expect(hue).toBeCloseTo(240, -1);
    expect(tone).toBeCloseTo(0.5, 1);
  });

  it.each([
    { title: '흰색은 가장 연한 끝이다', color: '#FFFFFF', expected: 0 },
    { title: '검정은 가장 진한 끝이다', color: '#000000', expected: 1 },
    { title: '읽지 못하는 색은 맨 앞이다', color: 'red', expected: 0 },
  ])('$title', ({ color, expected }) => {
    // When
    const { tone } = getCategoryHueTone(color);

    // Then
    expect(tone).toBe(expected);
  });
});
