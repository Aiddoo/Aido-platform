import { getInkColor } from '@src/shared/utils/ink-color';

import { CATEGORY_COLORS } from './todo-category.constants';

describe('CATEGORY_COLORS', () => {
  it('고를 수 있는 색 열여섯 가운데 흰 그림이 묻히는 밝은 색만 어두운 그림을 쓴다', () => {
    // When
    const brightColors = CATEGORY_COLORS.filter((color) => getInkColor(color) !== '#ffffff');

    // Then
    expect(brightColors).toEqual(['#FFB3B3', '#FCC419', '#94D82D']);
  });
});
