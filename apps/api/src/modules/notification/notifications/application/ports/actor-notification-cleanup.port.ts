import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export interface DeleteActorNotificationsCommand {
  readonly actorId: UserId;
}

export interface DeleteActorNotificationsResult {
  readonly affectedUserIds: readonly UserId[];
}

// 계정 삭제 트랜잭션 안에서 알림을 지우고 커밋 뒤 캐시를 정리할 수신자를 돌려준다.
export abstract class ActorNotificationRemoverPort {
  abstract execute(
    command: DeleteActorNotificationsCommand,
  ): Promise<DeleteActorNotificationsResult>;
}

export interface InvalidateRecipientUnreadCountsCommand {
  readonly userIds: readonly UserId[];
}

export abstract class RecipientUnreadCountInvalidatorPort {
  abstract execute(command: InvalidateRecipientUnreadCountsCommand): Promise<void>;
}
