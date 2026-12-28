import { FriendshipLockKeys } from "#api/modules/social/friendships/social-friendships.public";
import type { InviteConfigPort } from "#api/modules/social/invites/social-invites.public";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";

import { InviteRedemptionId } from "../../domain/invite-redemption-id.vo.js";
import { InviteRedemptionLogEvent } from "../invite-redemptions.log-events.js";
import type { InviteNotifierPort } from "../ports/invite-notifier.port.js";
import type { InviteRedemptionReaderPort } from "../ports/invite-redemption.reader.port.js";
import type { InviteRedemptionRepositoryPort } from "../ports/invite-redemption.repository.port.js";
import type { InviteUserReaderPort } from "../ports/invite-user.reader.port.js";
import type { CheckInvitePairReachabilityUseCase } from "./check-invite-pair-reachability.use-case.js";

export interface SendInviteQualifyReminderCommand {
  readonly redemptionId: string;
  readonly now: Temporal.Instant;
}

type QualifyReminderSkipReason = "disabled" | "not-due" | "quiet-hours" | "unreachable";

export type SendInviteQualifyReminderResult =
  | { readonly status: "sent" }
  | { readonly status: "skipped"; readonly reason: QualifyReminderSkipReason };

export interface SendInviteQualifyReminderDependencies {
  readonly unitOfWork: UnitOfWorkPort;
  readonly mutationLock: MutationLockPort;
  readonly inviteRedemptionReader: Pick<InviteRedemptionReaderPort, "findPairById">;
  readonly inviteRedemptionRepository: Pick<
    InviteRedemptionRepositoryPort,
    "findByIdForUpdate" | "save"
  >;
  readonly userReader: Pick<InviteUserReaderPort, "findDisplayName">;
  readonly pairReachability: Pick<CheckInvitePairReachabilityUseCase, "execute">;
  readonly notifier: Pick<InviteNotifierPort, "notifyQualifyReminder" | "isInQuietHours">;
  readonly inviteConfig: Pick<InviteConfigPort, "isEnabled">;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

function skipped(reason: QualifyReminderSkipReason): SendInviteQualifyReminderResult {
  return { status: "skipped", reason };
}

/**
 * 예약한 시각에 자격을 다시 확인하고 수락 한 건에 한 번만 알린다. 수락 행을 잠근 채 발송 표시와 알림 기록을
 * 같은 트랜잭션에 남겨, 작업이 다시 실행되거나 할 일 완료와 겹쳐도 두 번 보내지 않고 이미 사용 시작한
 * 사람에게도 보내지 않는다. 푸시는 커밋 뒤에 나간다.
 */
export class SendInviteQualifyReminderUseCase {
  readonly #dependencies: SendInviteQualifyReminderDependencies;

  constructor(dependencies: SendInviteQualifyReminderDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    command: SendInviteQualifyReminderCommand,
  ): Promise<SendInviteQualifyReminderResult> {
    const result = await this.#send(command);
    this.#dependencies.logger.log(
      result.status === "sent"
        ? {
            event: InviteRedemptionLogEvent.QUALIFY_REMINDER_SENT,
            redemptionId: command.redemptionId,
          }
        : {
            event: InviteRedemptionLogEvent.QUALIFY_REMINDER_SKIPPED,
            redemptionId: command.redemptionId,
            reason: result.reason,
          },
    );
    return result;
  }

  async #send(command: SendInviteQualifyReminderCommand): Promise<SendInviteQualifyReminderResult> {
    const {
      unitOfWork,
      mutationLock,
      inviteRedemptionReader,
      inviteRedemptionRepository,
      userReader,
      pairReachability,
      notifier,
      inviteConfig,
    } = this.#dependencies;
    if (!inviteConfig.isEnabled) {
      return skipped("disabled");
    }

    const redemptionId = InviteRedemptionId.reconstitute(command.redemptionId);
    const pair = await inviteRedemptionReader.findPairById(redemptionId);
    if (pair == null) {
      return skipped("not-due");
    }

    return unitOfWork.run(async () => {
      // 같은 초대 재수락과 잠금 순서를 맞춰 친구 쌍을 먼저, 수락 행을 나중에 잠근다
      await mutationLock.acquire([FriendshipLockKeys.pair(pair.inviteeId, pair.inviterId)]);
      const redemption = await inviteRedemptionRepository.findByIdForUpdate(redemptionId);
      const inviterId = redemption?.inviterId;
      if (
        redemption == null ||
        inviterId == null ||
        !inviterId.equals(pair.inviterId) ||
        !redemption.inviteeId.equals(pair.inviteeId) ||
        !redemption.isQualifyReminderDue(command.now)
      ) {
        return skipped("not-due");
      }
      // 작업이 늦게 돌아 야간이면 표시하지 않고 남겨 다음 정비 작업이 다시 예약한다
      if (await notifier.isInQuietHours(redemption.inviteeId, command.now)) {
        return skipped("quiet-hours");
      }
      if (!(await pairReachability.execute(pair))) {
        return skipped("unreachable");
      }
      const inviterName = await userReader.findDisplayName(inviterId);
      if (inviterName == null) {
        return skipped("unreachable");
      }

      if (!redemption.markQualifyReminderSent(command.now)) {
        return skipped("not-due");
      }
      await inviteRedemptionRepository.save(redemption);
      await notifier.notifyQualifyReminder({
        inviteeId: redemption.inviteeId,
        inviterName,
        redemptionId: redemption.id,
      });
      return { status: "sent" };
    });
  }
}
