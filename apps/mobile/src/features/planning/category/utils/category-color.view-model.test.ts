import { CATEGORY_COLORS } from '../constants/todo-category.constants';
import { getCategoryIconColor } from './category-color.view-model';

describe('getCategoryIconColor', () => {
  it.each([
    { title: '앱의 기본 주황', color: '#FF6B43', expected: '#ffffff' },
    { title: '검정', color: '#000000', expected: '#ffffff' },
    { title: '연분홍', color: '#FFB3B3', expected: 'rgb(77, 54, 54)' },
    { title: '노랑', color: '#FCC419', expected: 'rgb(76, 59, 8)' },
    { title: '흰색', color: '#ffffff', expected: 'rgb(77, 77, 77)' },
    { title: '읽지 못하는 값', color: 'red', expected: '#ffffff' },
  ])('$title 위의 그림은 $expected다', ({ color, expected }) => {
    // When
    const iconColor = getCategoryIconColor(color);

    // Then
    expect(iconColor).toBe(expected);
  });

  it('고를 수 있는 색 열여섯 가운데 흰 그림이 묻히는 밝은 색만 어두운 그림을 쓴다', () => {
    // When
    const brightColors = CATEGORY_COLORS.filter(
      (color) => getCategoryIconColor(color) !== '#ffffff',
    );

    // Then
    expect(brightColors).toEqual(['#FFB3B3', '#FCC419', '#94D82D']);
  });
});
