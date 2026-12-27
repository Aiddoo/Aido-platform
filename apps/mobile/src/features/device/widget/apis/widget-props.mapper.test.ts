import { createWidgetDaySnapshot } from '../__tests__/widget-snapshot.fixtures';
import { toWidgetProps } from './widget-props.mapper';

describe('toWidgetProps', () => {
  it('양 플랫폼에 같은 표시 정보와 콜드 실행 계약을 전달한다', () => {
    // Given
    const snapshot = createWidgetDaySnapshot();

    // When
    const props = toWidgetProps(snapshot, 'data', 'aido');

    // Then
    expect(props.topTodos).toEqual(
      snapshot.topTodos.map((todo) => ({
        id: todo.id,
        title: todo.title,
        completed: todo.completed,
        color: todo.categoryColor,
        checkColor: '#1F1F1F',
        destination: `aido://todo/${todo.id}`,
      })),
    );
  });

  it('1.19.0이 남긴 문구에도 남은 수와 만들기 이름을 적는다', () => {
    // Given
    const snapshot = createWidgetDaySnapshot();

    // When
    const props = toWidgetProps(snapshot, 'data', 'aido');

    // Then
    expect(props.remaining).toEqual({
      lead: '',
      count: '2',
      tail: '오늘의 할 일',
      label: '2 오늘의 할 일',
    });
    expect(props.addTodoLabel).toBe(snapshot.strings.emptyCta);
  });

  it.each([
    { totalTodos: 99, count: '99', label: '99개 남았어요' },
    { totalTodos: 100, count: '99+', label: '99+개 남았어요' },
  ])('남은 것이 $totalTodos개면 $count로 적는다', ({ totalTodos, count, label }) => {
    // Given
    const { strings } = createWidgetDaySnapshot();
    const snapshot = createWidgetDaySnapshot({
      totalTodos,
      completedTodos: 0,
      strings: { ...strings, remainingTemplate: '{count}개 남았어요' },
    });

    // When
    const { remaining } = toWidgetProps(snapshot, 'data', 'aido');

    // Then
    expect(remaining).toEqual({ lead: '', count, tail: '개 남았어요', label });
  });

  it('날짜가 지난 타임라인은 새로운 날 문구를 표시한다', () => {
    // Given
    const snapshot = createWidgetDaySnapshot();

    // When
    const props = toWidgetProps(snapshot, 'stale', 'aido');

    // Then
    expect(props.stateTitle).toBe(snapshot.strings.staleTitle);
    expect(props.stateCta).toBe(snapshot.strings.staleCta);
  });

  it('손상된 카테고리 색상을 native renderer에 넘기지 않는다', () => {
    // Given
    const snapshot = createWidgetDaySnapshot({
      topTodos: [
        {
          id: 1,
          title: 'Todo',
          completed: false,
          categoryColor: 'invalid',
          scheduledLocalTime: null,
        },
      ],
    });

    // When
    const props = toWidgetProps(snapshot, 'data', 'aido');

    // Then
    expect(props.topTodos[0]?.color).toBe('#FF6B43');
  });

  it('개발 앱은 개발 스킴으로 오늘 보기와 작성 화면을 연다', () => {
    // Given
    const snapshot = createWidgetDaySnapshot();

    // When
    const props = toWidgetProps(snapshot, 'data', 'aido-dev');

    // Then
    expect(props.openAppUrl).toBe('aido-dev://feed?date=today');
    expect(props.addTodoUrl).toBe('aido-dev://feed?date=today&action=add-todo');
    expect(props.topTodos[0]?.destination).toBe('aido-dev://todo/1');
  });
});
