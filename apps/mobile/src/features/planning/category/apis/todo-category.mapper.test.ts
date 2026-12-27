import { toTodoCategoryChange } from './todo-category.mapper';

describe('toTodoCategoryChange', () => {
  it('고른 그림은 이름·색과 함께 보낸다', () => {
    // When
    const change = toTodoCategoryChange({ name: '운동', color: '#FF6B43', icon: 'paw' });

    // Then
    expect(change).toEqual({ name: '운동', color: '#FF6B43', icon: 'paw' });
  });

  it('고르지 않은 그림은 칸째 뺀다', () => {
    // When
    const change = toTodoCategoryChange({ name: '운동', color: '#FF6B43', icon: null });

    // Then
    // null을 보내면 서버가 이 앱이 모르는 새 그림을 지운다
    expect(change).not.toHaveProperty('icon');
  });
});
