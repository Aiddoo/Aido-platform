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
});
