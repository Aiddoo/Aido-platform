import { findFocusedRoute } from './find-focused-route';

/** 할 일 목록 위에 새 할 일 시트를 띄운 앱 */
const SHEET_OVER_FEED = {
  index: 0,
  routes: [
    {
      name: '(app)',
      state: {
        index: 1,
        routes: [
          { name: '(tabs)', state: { index: 0, routes: [{ name: 'feed/index' }] } },
          { name: 'todo/new' },
        ],
      },
    },
  ],
};

describe('findFocusedRoute', () => {
  it('가장 안쪽 내비게이터에서 focus된 화면을 찾는다', () => {
    // Given
    const state = SHEET_OVER_FEED;

    // When
    const route = findFocusedRoute(state);

    // Then
    expect(route?.name).toBe('todo/new');
  });

  it('건너뛸 화면이 안쪽 내비게이터에 있어도 그 밑에 보이는 화면을 찾는다', () => {
    // Given
    const state = SHEET_OVER_FEED;

    // When
    const route = findFocusedRoute(state, { isSkipped: ({ name }) => name === 'todo/new' });

    // Then
    expect(route?.name).toBe('feed/index');
  });

  it('시트를 건너뛰어도 아직 선택하지 않은 뒤쪽 화면은 보지 않는다', () => {
    // Given
    const state = {
      index: 1,
      routes: [{ name: 'feed/index' }, { name: 'todo/new' }, { name: 'notifications' }],
    };

    // When
    const route = findFocusedRoute(state, { isSkipped: ({ name }) => name === 'todo/new' });

    // Then
    expect(route?.name).toBe('feed/index');
  });

  it('내비게이션 상태가 아직 없으면 화면도 없다', () => {
    // Given
    const state = undefined;

    // When
    const route = findFocusedRoute(state);

    // Then
    expect(route).toBeUndefined();
  });
});
