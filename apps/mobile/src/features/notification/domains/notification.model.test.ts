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

  describe('isFromFriend', () => {
    it.each([
      { type: 'NUDGE_RECEIVED', sender: { profileImage: null }, expected: true },
      // 보낸 친구가 탈퇴했다
      { type: 'NUDGE_RECEIVED', sender: null, expected: true },
      // 콕을 권하는 알림은 서버가 보낸다
      { type: 'NUDGE_SUGGEST', sender: null, expected: false },
      { type: 'SYSTEM_NOTICE', sender: null, expected: false },
    ] as const)('$type의 보낸 사람이 $sender면 친구가 한 일인지는 $expected다', (scenario) => {
      // Given
      const { type, sender, expected } = scenario;
      const notification = createNotification({ type, sender });

      // When
      const result = NotificationPolicy.isFromFriend(notification);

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
