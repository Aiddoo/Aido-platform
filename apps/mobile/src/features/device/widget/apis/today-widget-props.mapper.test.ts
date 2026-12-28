import { createWidgetDay } from '../__tests__/widget-snapshot.fixtures';
import { toTodayWidgetProps } from './today-widget-props.mapper';

describe('toTodayWidgetProps', () => {
  it('할 일을 색과 시각, 누르면 여는 주소와 함께 남은 것부터 전한다', () => {
    // Given
    const day = createWidgetDay({
      topTodos: [
        {
          id: 1,
          title: '운동하기',
          completed: true,
          categoryColor: '#B3E5C1',
          scheduledLocalTime: null,
        },
        {
          id: 2,
          title: '회의',
          completed: false,
          categoryColor: '#4060E0',
          scheduledLocalTime: '15:00',
        },
      ],
    });

    // When
    const { todos } = toTodayWidgetProps(day, 'data', 'aido');

    // Then
    expect(todos).toEqual([
      {
        title: '회의',
        completed: false,
        color: '#4060E0',
        checkColor: '#ffffff',
        timeLabel: '오후\u00A03:00',
        destination: 'aido://todo/2',
      },
      {
        title: '운동하기',
        completed: true,
        color: '#B3E5C1',
        checkColor: '#36453a',
        timeLabel: undefined,
        destination: 'aido://todo/1',
      },
    ]);
  });

  it.each([
    { totalTodos: 99, completedTodos: 0, count: '99', label: '99개 남았어요' },
    { totalTodos: 100, completedTodos: 0, count: '99+', label: '99+개 남았어요' },
    { totalTodos: 150, completedTodos: 51, count: '99', label: '99개 남았어요' },
    { totalTodos: 150, completedTodos: 50, count: '99+', label: '99+개 남았어요' },
  ])(
    '$totalTodos개 중 $completedTodos개를 끝내면 남은 수만 $count로 적는다',
    ({ totalTodos, completedTodos, count, label }) => {
      // Given
      const day = createWidgetDay({ totalTodos, completedTodos });

      // When
      const props = toTodayWidgetProps(day, 'data', 'aido');

      // Then
      expect(props.remaining).toEqual({
        lead: '',
        count,
        tail: '개 남았어요',
        label,
        short: '남음',
      });
      expect(props.totalCount).toBe(totalTodos);
      expect(props.completedCount).toBe(completedTodos);
    },
  );

  it('할 일이 남은 날에는 안내를 두지 않는다', () => {
    // When
    const { notice } = toTodayWidgetProps(createWidgetDay(), 'data', 'aido');

    // Then
    expect(notice).toBeUndefined();
  });

  it.each([
    { name: '다 한 날', status: 'data', completedTodos: 5, kind: 'allDone', title: '다 했어요' },
    { name: '빈 날', status: 'empty', completedTodos: 0, kind: 'empty', title: '비어 있어요' },
    { name: '지난 값', status: 'stale', completedTodos: 5, kind: 'stale', title: '새 하루예요' },
    {
      name: '로그아웃',
      status: 'loggedOut',
      completedTodos: 0,
      kind: 'loggedOut',
      title: '반가워요',
    },
  ] as const)('$name은 목록 대신 한마디를 전한다', ({ status, completedTodos, kind, title }) => {
    // Given
    const day = createWidgetDay({ completedTodos });

    // When
    const { notice } = toTodayWidgetProps(day, status, 'aido');

    // Then
    expect(notice).toMatchObject({ kind, title });
  });

  it('손상된 카테고리 색은 앱 색으로 바꾼다', () => {
    // Given
    const day = createWidgetDay({
      topTodos: [
        {
          id: 1,
          title: '장보기',
          completed: false,
          categoryColor: 'invalid',
          scheduledLocalTime: null,
        },
      ],
    });

    // When
    const { todos } = toTodayWidgetProps(day, 'data', 'aido');

    // Then
    expect(todos[0]?.color).toBe('#FF6B43');
  });

  it('개발 앱은 개발 스킴으로 오늘 보기와 작성 화면을 연다', () => {
    // When
    const props = toTodayWidgetProps(createWidgetDay(), 'data', 'aido-dev');

    // Then
    expect(props.openAppUrl).toBe('aido-dev://feed?date=today');
    expect(props.addTodo).toEqual({
      url: 'aido-dev://feed?date=today&action=add-todo',
      label: '할 일 만들기',
    });
    expect(props.todos[0]?.destination).toBe('aido-dev://todo/1');
  });
});
