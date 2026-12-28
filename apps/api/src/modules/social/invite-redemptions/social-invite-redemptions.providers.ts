import type { Provider } from "@nestjs/common";

import {
  FriendshipEstablisherPort,
  MutualFriendReaderPort,
} from "#api/modules/social/friendships/social-friendships.public";
import {
  InviteConfigPort,
  InviteReaderPort,
} from "#api/modules/social/invites/social-invites.public";
import { ReminderNudgeAvailabilityReaderPort } from "#api/modules/social/reminder-nudges/social-reminder-nudges-queries.public";
import { UserBlockReaderPort } from "#api/modules/social/user-blocks/social-user-blocks.public";
import { loggerFor, provideUseCase } from "#api/platform/di/provide-use-case";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";

import { ClaimHasherPort } from "./application/ports/claim-hasher.port.js";
import { InviteNotifierPort } from "./application/ports/invite-notifier.port.js";
import { InviteQualifyReminderSchedulerPort } from "./application/ports/invite-qualify-reminder-scheduler.port.js";
import { InviteRedemptionReaderPort } from "./application/ports/invite-redemption.reader.port.js";
import { InviteRedemptionRepositoryPort } from "./application/ports/invite-redemption.repository.port.js";
import { InviteRewardSchedulerPort } from "./application/ports/invite-reward-scheduler.port.js";
import { InviteUserReaderPort } from "./application/ports/invite-user.reader.port.js";
import { InvitedFriendReaderPort } from "./application/ports/invited-friend.reader.port.js";
import { RewardApplierPort } from "./application/ports/reward-applier.port.js";
import { RewardClaimRepositoryPort } from "./application/ports/reward-claim.repository.port.js";
import { RewardGrantRepositoryPort } from "./application/ports/reward-grant.repository.port.js";
import { CheckInvitePairReachabilityUseCase } from "./application/use-cases/check-invite-pair-reachability.use-case.js";
import { ExpireStaleRedemptionsUseCase } from "./application/use-cases/expire-stale-redemptions.use-case.js";
import { GetInvitedFriendsUseCase } from "./application/use-cases/get-invited-friends.use-case.js";
import { GrantInviteRewardsUseCase } from "./application/use-cases/grant-invite-rewards.use-case.js";
import { RecordInviteRedemptionUseCase } from "./application/use-cases/record-invite-redemption.use-case.js";
import { RecordInviteeActivityUseCase } from "./application/use-cases/record-invitee-activity.use-case.js";
import { RedeemInviteUseCase } from "./application/use-cases/redeem-invite.use-case.js";
import { ScheduleInviteQualifyRemindersUseCase } from "./application/use-cases/schedule-invite-qualify-reminders.use-case.js";
import { SendInviteQualifyReminderUseCase } from "./application/use-cases/send-invite-qualify-reminder.use-case.js";
import { HmacClaimHasherAdapter } from "./infrastructure/adapters/hmac-claim-hasher.adapter.js";
import { InviteNotifierAdapter } from "./infrastructure/adapters/invite-notifier.adapter.js";
import { InviteUserReaderAdapter } from "./infrastructure/adapters/invite-user-reader.adapter.js";
import { RewardApplierAdapter } from "./infrastructure/adapters/reward-applier.adapter.js";
import { InviteQualifyReminderSchedulerAdapter } from "./infrastructure/jobs/invite-qualify-reminder-scheduler.adapter.js";
import { InviteRewardSchedulerAdapter } from "./infrastructure/jobs/invite-reward-scheduler.adapter.js";
import { DrizzleInviteRedemptionRepository } from "./infrastructure/persistence/drizzle-invite-redemption.repository.js";
import { DrizzleInvitedFriendReader } from "./infrastructure/persistence/drizzle-invited-friend.reader.js";
import { DrizzleRewardClaimRepository } from "./infrastructure/persistence/drizzle-reward-claim.repository.js";
import { DrizzleRewardGrantRepository } from "./infrastructure/persistence/drizzle-reward-grant.repository.js";

export const SOCIAL_INVITE_REDEMPTIONS_PROVIDERS = [
  { provide: InviteRedemptionRepositoryPort, useClass: DrizzleInviteRedemptionRepository },
  { provide: RewardGrantRepositoryPort, useClass: DrizzleRewardGrantRepository },
  { provide: RewardClaimRepositoryPort, useClass: DrizzleRewardClaimRepository },
  { provide: InviteUserReaderPort, useClass: InviteUserReaderAdapter },
  { provide: InvitedFriendReaderPort, useClass: DrizzleInvitedFriendReader },
  { provide: ClaimHasherPort, useClass: HmacClaimHasherAdapter },
  { provide: InviteNotifierPort, useClass: InviteNotifierAdapter },
  { provide: RewardApplierPort, useClass: RewardApplierAdapter },
  { provide: InviteRewardSchedulerPort, useClass: InviteRewardSchedulerAdapter },
  {
    provide: InviteQualifyReminderSchedulerPort,
    useClass: InviteQualifyReminderSchedulerAdapter,
  },
  provideUseCase(GetInvitedFriendsUseCase, {
    inviteRedemptionReader: InviteRedemptionReaderPort,
    invitedFriendReader: InvitedFriendReaderPort,
    inviteConfig: InviteConfigPort,
    mutualFriendReader: MutualFriendReaderPort,
    reminderNudgeAvailabilityReader: ReminderNudgeAvailabilityReaderPort,
    clock: ClockPort,
  }),
  provideUseCase(CheckInvitePairReachabilityUseCase, {
    mutualFriendReader: MutualFriendReaderPort,
    blockReader: UserBlockReaderPort,
  }),
  provideUseCase(RecordInviteRedemptionUseCase, {
    inviteRedemptionRepository: InviteRedemptionRepositoryPort,
    rewardClaimRepository: RewardClaimRepositoryPort,
    rewardGrantRepository: RewardGrantRepositoryPort,
    rewardApplier: RewardApplierPort,
    rewardScheduler: InviteRewardSchedulerPort,
  }),
  provideUseCase(RedeemInviteUseCase, {
    unitOfWork: UnitOfWorkPort,
    mutationLock: MutationLockPort,
    inviteReader: InviteReaderPort,
    inviteRedemptionRepository: InviteRedemptionRepositoryPort,
    rewardClaimRepository: RewardClaimRepositoryPort,
    rewardGrantRepository: RewardGrantRepositoryPort,
    recordInviteRedemption: RecordInviteRedemptionUseCase,
    userReader: InviteUserReaderPort,
    mutualFriendReader: MutualFriendReaderPort,
    blockReader: UserBlockReaderPort,
    pairReachability: CheckInvitePairReachabilityUseCase,
    friendshipEstablisher: FriendshipEstablisherPort,
    claimHasher: ClaimHasherPort,
    notifier: InviteNotifierPort,
    inviteConfig: InviteConfigPort,
    clock: ClockPort,
    logger: loggerFor(RedeemInviteUseCase),
  }),
  provideUseCase(RecordInviteeActivityUseCase, {
    unitOfWork: UnitOfWorkPort,
    mutationLock: MutationLockPort,
    inviteRedemptionRepository: InviteRedemptionRepositoryPort,
    inviteRedemptionReader: InviteRedemptionReaderPort,
    rewardGrantRepository: RewardGrantRepositoryPort,
    userReader: InviteUserReaderPort,
    pairReachability: CheckInvitePairReachabilityUseCase,
    rewardScheduler: InviteRewardSchedulerPort,
    notifier: InviteNotifierPort,
    inviteConfig: InviteConfigPort,
    clock: ClockPort,
    logger: loggerFor(RecordInviteeActivityUseCase),
  }),
  provideUseCase(GrantInviteRewardsUseCase, {
    unitOfWork: UnitOfWorkPort,
    rewardGrantRepository: RewardGrantRepositoryPort,
    inviteRedemptionRepository: InviteRedemptionRepositoryPort,
    rewardApplier: RewardApplierPort,
    notifier: InviteNotifierPort,
    alert: OperationalAlertPort,
    inviteConfig: InviteConfigPort,
    clock: ClockPort,
    logger: loggerFor(GrantInviteRewardsUseCase),
  }),
  provideUseCase(ExpireStaleRedemptionsUseCase, {
    unitOfWork: UnitOfWorkPort,
    inviteRedemptionRepository: InviteRedemptionRepositoryPort,
    rewardGrantRepository: RewardGrantRepositoryPort,
    rewardScheduler: InviteRewardSchedulerPort,
    inviteConfig: InviteConfigPort,
    logger: loggerFor(ExpireStaleRedemptionsUseCase),
  }),
  provideUseCase(ScheduleInviteQualifyRemindersUseCase, {
    inviteRedemptionReader: InviteRedemptionReaderPort,
    reminderScheduler: InviteQualifyReminderSchedulerPort,
    inviteConfig: InviteConfigPort,
    logger: loggerFor(ScheduleInviteQualifyRemindersUseCase),
  }),
  provideUseCase(SendInviteQualifyReminderUseCase, {
    unitOfWork: UnitOfWorkPort,
    mutationLock: MutationLockPort,
    inviteRedemptionReader: InviteRedemptionReaderPort,
    inviteRedemptionRepository: InviteRedemptionRepositoryPort,
    userReader: InviteUserReaderPort,
    pairReachability: CheckInvitePairReachabilityUseCase,
    notifier: InviteNotifierPort,
    inviteConfig: InviteConfigPort,
    logger: loggerFor(SendInviteQualifyReminderUseCase),
  }),
] satisfies Provider[];
