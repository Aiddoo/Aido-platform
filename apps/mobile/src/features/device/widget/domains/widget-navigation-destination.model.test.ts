import { parseWidgetNavigation } from '../apis/widget-navigation.mapper';
import { WidgetNavigationDestinationPolicy } from './widget-navigation-destination.model';

describe('WidgetNavigationDestinationPolicy', () => {
  describe('canOpenWithoutOwner', () => {
    it('계정 없는 위젯 클릭은 동작 없는 피드만 연다', () => {
      // Given
      const feed = parseWidgetNavigation('aido://feed?date=today');
      const addTodo = parseWidgetNavigation('aido://feed?date=today&action=add-todo');

      // When
      const canOpenFeed =
        feed != null && WidgetNavigationDestinationPolicy.canOpenWithoutOwner(feed);
      const canOpenAddTodo =
        addTodo != null && WidgetNavigationDestinationPolicy.canOpenWithoutOwner(addTodo);

      // Then
      expect(addTodo).not.toBeNull();
      expect(canOpenFeed).toBe(true);
      expect(canOpenAddTodo).toBe(false);
    });
  });

  describe('isWakeDestination', () => {
    it.each([
      ['aido://feed?date=today', true],
      ['aido-dev://feed?date=today', true],
      ['aido://feed?date=today&action=add-todo', false],
      ['aido://feed?date=2026-10-05', false],
      ['aido://todo/12', false],
    ])('Android가 앱을 깨우는 오늘 피드만 깨우기 목적지다(%s → %s)', (uri, expected) => {
      // Given
      const destination = parseWidgetNavigation(uri);

      // When
      const isWake =
        destination != null && WidgetNavigationDestinationPolicy.isWakeDestination(destination);

      // Then
      expect(isWake).toBe(expected);
    });
  });
});
