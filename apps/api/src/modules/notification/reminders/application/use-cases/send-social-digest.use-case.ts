import type { SupportedLocale } from "@aido/api/vocabulary";
import { chunk, groupBy } from "es-toolkit";

import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { RECIPIENT_PAGE_SIZE, sendRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
import { createSocialDigestNotificationMessage } from "../../../shared/application/messages/scheduler-notification.messages.js";
import { getNotificationFriendFallback } from "../../../shared/application/messages/social-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import type { ReEngagementReaderPort } from "../ports/re-engagement.reader.port.js";
import type { SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type {
  FollowPairReadModel,
  SocialDigestCandidateReadModel,
} from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface SocialDigestStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: Pick<
    ReEngagementReaderPort,
    "listAcceptedFollows" | "listFriendsWithTodayTodos" | "listSocialDigestCandidates"
  >;
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "getUserLocales">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class SendSocialDigestUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: SocialDigestStrategyDependencies;

  constructor(dependencies: SocialDigestStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    timezoneContext: TimezoneContext,
    recipientUserIds: readonly string[] = [],
  ): Promise<{ sent: number }> {
    const sent = await sendRecipientPages(
      chunk(recipientUserIds, RECIPIENT_PAGE_SIZE),
      (pageUserIds) => this.#sendPage(timezoneContext, pageUserIds),
    );
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.SOCIAL_DIGEST_SENT,
        timezones: timezoneContext.timezones,
        count: sent,
      });
    }
    return { sent };
  }

  async #sendPage(
    timezoneContext: TimezoneContext,
    recipientUserIds: readonly string[],
  ): Promise<number> {
    const { today, tomorrow } = timezoneContext;

    const candidates = await this.#findCandidates(timezoneContext, recipientUserIds);
    if (candidates.length === 0) {
      return 0;
    }

    const candidateIds = candidates.map((u) => u.id);

    const allFollows = await this.#dependencies.reader.listAcceptedFollows(
      candidateIds.map((candidateId) => UserId.reconstitute(candidateId)),
    );

    const { friendIdMap, allFriendIds } = toFriendIdsByUser(allFollows, new Set(candidateIds));

    if (allFriendIds.size === 0) {
      return 0;
    }

    const friendsWithTodos = await this.#dependencies.reader.listFriendsWithTodayTodos({
      friendIds: [...allFriendIds].map((friendId) => UserId.reconstitute(friendId)),
      today,
      tomorrow,
    });

    const completedFriendMap = new Map(
      friendsWithTodos
        .filter((friend) => friend.todos.length > 0 && friend.todos.every((t) => t.completed))
        .map((friend) => [friend.id, { name: friend.profile?.name ?? null }]),
    );

    const localeOf = await this.#dependencies.preferenceReader.getUserLocales(
      candidates.map((u) => UserId.reconstitute(u.id)),
    );

    const notifications: CreateNotificationData[] = [];

    for (const user of candidates) {
      const userFriendIds = friendIdMap.get(user.id);

      if (userFriendIds == null || userFriendIds.size === 0) {
        continue;
      }

      const completedFriends = [...userFriendIds]
        .map((id) => completedFriendMap.get(id))
        .filter((f): f is { name: string | null } => f != null);

      if (completedFriends.length === 0) {
        continue;
      }

      notifications.push(
        toSocialDigestNotification({
          translator: this.#dependencies.translator,
          userId: user.id,
          completedFriends,
          locale: localeOf(user.id),
          today,
        }),
      );
    }

    if (notifications.length > 0) {
      await this.#dependencies.notificationPublisher.execute(notifications);
    }
    return notifications.length;
  }

  async #findCandidates(
    timezoneContext: TimezoneContext,
    recipientUserIds: readonly string[],
  ): Promise<SocialDigestCandidateReadModel[]> {
    const { timezones, today, tomorrow } = timezoneContext;
    const users = await this.#dependencies.reader.listSocialDigestCandidates({
      timezones,
      today,
      tomorrow,
      recipientUserIds: recipientUserIds.map((userId) => UserId.reconstitute(userId)),
    });

    const incompleteUsers = users.filter((u) => u.todos.some((t) => !t.completed));

    if (incompleteUsers.length === 0) {
      return [];
    }

    const [alreadyNotified, streakAtRiskNotified] = await Promise.all([
      this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: incompleteUsers.map((u) => UserId.reconstitute(u.id)),
        type: "SOCIAL_DIGEST",
        notificationDate: today,
      }),
      this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: incompleteUsers.map((u) => UserId.reconstitute(u.id)),
        type: "STREAK_AT_RISK",
        notificationDate: today,
      }),
    ]);

    return incompleteUsers.filter(
      (u) => !alreadyNotified.has(u.id) && !streakAtRiskNotified.has(u.id),
    );
  }
}

function toFriendIdsByUser(
  follows: readonly FollowPairReadModel[],
  candidateIdSet: ReadonlySet<string>,
): { friendIdMap: Map<string, Set<string>>; allFriendIds: Set<string> } {
  const friendships = follows
    .flatMap((follow) => [
      { userId: follow.followerId, friendId: follow.followingId },
      { userId: follow.followingId, friendId: follow.followerId },
    ])
    .filter(({ userId }) => candidateIdSet.has(userId));
  const friendIdMap = new Map(
    Object.entries(groupBy(friendships, ({ userId }) => userId)).map(([userId, rows]) => [
      userId,
      new Set(rows.map(({ friendId }) => friendId)),
    ]),
  );
  return { friendIdMap, allFriendIds: new Set(friendships.map(({ friendId }) => friendId)) };
}

function toSocialDigestNotification({
  translator,
  userId,
  completedFriends,
  locale,
  today,
}: {
  readonly userId: string;
  readonly completedFriends: readonly { readonly name: string | null }[];
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly locale: SupportedLocale;
  readonly today: Temporal.PlainDate;
}): CreateNotificationData {
  const fallbackName = getNotificationFriendFallback(locale);
  const variantContext = {
    campaignKey: SCHEDULER_CAMPAIGN_KEY.SOCIAL_DIGEST,
    recipientId: userId,
    occurrenceKey: today.toString(),
  };
  const message =
    completedFriends.length === 1
      ? createSocialDigestNotificationMessage({
          translator,
          kind: "single",
          friendName: completedFriends[0]?.name ?? fallbackName,
          locale,
          variantContext,
        })
      : createSocialDigestNotificationMessage({
          translator,
          kind: "multiple",
          completedFriendCount: completedFriends.length,
          locale,
          variantContext,
        });

  return {
    userId,
    type: "SOCIAL_DIGEST",
    purpose: "ENGAGEMENT",
    campaignKey: SCHEDULER_CAMPAIGN_KEY.SOCIAL_DIGEST,
    variantId: message.variantId,
    title: message.title,
    body: message.body,
    copyKey: message.copyKey,
    copyFacts: message.copyFacts,
    notificationDate: today,
  };
}
