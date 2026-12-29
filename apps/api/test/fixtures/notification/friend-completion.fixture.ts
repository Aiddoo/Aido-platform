import type { SendFriendCompletionNotificationsInput } from "#api/modules/notification/notifications/application/use-cases/send-friend-completion-notifications.use-case";

export function createFriendCompletionInputFixture(
  overrides: Partial<SendFriendCompletionNotificationsInput> = {},
): SendFriendCompletionNotificationsInput {
  return {
    friendId: "friend-1",
    friendName: "민재",
    notifyUserIds: ["user-1", "user-2"],
    timezone: "Asia/Seoul",
    ...overrides,
  };
}
