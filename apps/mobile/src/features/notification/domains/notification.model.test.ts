import { createNotification } from '../__tests__/notification.fixtures';
import { NotificationPolicy } from './notification.model';

describe('NotificationPolicy', () => {
  describe('findAiFeature', () => {
    it.each([
      ['WEEKLY_REPORT', 'AI_REPORT'],
      ['MONTHLY_REPORT', 'AI_REPORT'],
      ['AI_SUGGESTION', 'AI_SUGGESTION'],
      ['CHEER_RECEIVED', null],
      ['SYSTEM_NOTICE', null],
    ] as const)('%s 알림을 만든 프리미엄 AI 기능은 %s다', (type, expected) => {
      // Given
      const notification = createNotification({ type });

      // When
      const result = NotificationPolicy.findAiFeature(notification);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('isUnread', () => {
    it.each([
      [false, true],
      [true, false],
    ])('읽음이 %s면 안 읽은 알림인지는 %s다', (isRead, expected) => {
      // Given
      const notification = createNotification({ isRead });

      // When
      const result = NotificationPolicy.isUnread(notification);

      // Then
      expect(result).toBe(expected);
    });
  });
});
