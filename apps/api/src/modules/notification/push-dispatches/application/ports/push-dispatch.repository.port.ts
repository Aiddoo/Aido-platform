import type { NotificationId } from "../../../notifications/domain/notification-id.vo.js";
import type { PushDispatchId } from "../../domain/push-dispatch-id.vo.js";
import type { PushDispatch } from "../../domain/push-dispatch.aggregate.js";

// 알림 트랜잭션 안에서 발송과 전용 아웃박스를 함께 쓴다. 묶음 발행이 수백 건을 한 번에 넣어 묶음 메서드다
export abstract class PushDispatchRepositoryPort {
  abstract nextIds(count: number): Promise<PushDispatchId[]>;
  abstract saveAll(dispatches: readonly PushDispatch[]): Promise<void>;
  // 발송 상태는 단계 저장소가 바꾸고 있을 수 있어 열린 시각 한 칸만, 아직 비어 있을 때 채운다
  abstract markOpenedByNotificationId(
    notificationId: NotificationId,
    openedAt: Temporal.Instant,
  ): Promise<void>;
}
