import type { SupportedLocale } from "@aido/api/vocabulary";
import { keyBy } from "es-toolkit";

import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { MessageTranslatorPort } from "#api/shared/application/ports/message-translator.port";
import { readRecipientPages, sendRecipientPages } from "#api/shared/application/recipient-page";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { PublishNotificationBatchUseCase } from "../../../notifications/application/use-cases/publish-notification-batch.use-case.js";
import type { NotificationHistoryReaderPort } from "../../../notifications/notification-notifications.public.js";
import { createOnboardingNotificationMessage } from "../../../shared/application/messages/system-notification.messages.js";
import { SCHEDULER_CAMPAIGN_KEY } from "../../../shared/domain/notification-campaign.constants.js";
import type { CreateNotificationData } from "../../../shared/domain/notification-draft.constants.js";
import type { TimezoneContext } from "../../domain/local-clock.domain-service.js";
import {
  decideOnboardingGuide,
  isOnboardingDay,
  type OnboardingGuide,
  type OnboardingProgress,
  ONBOARDING_MAX_DAY,
  resolveOnboardingDeepLinkPath,
} from "../../domain/onboarding.domain-service.js";
import { localDayRangeAcross, localDaysSince } from "../../domain/reminder-day.domain-service.js";
import type { ReEngagementReaderPort } from "../ports/re-engagement.reader.port.js";
import type { SchedulerPreferenceReaderPort } from "../ports/scheduler-preference.reader.port.js";
import type { TimezoneReminderStrategyPort } from "../ports/timezone-reminder-strategy.port.js";
import type { OnboardingCandidateReadModel } from "../read-models/scheduler.read-model.js";
import { ReminderLogEvent } from "../reminders.log-events.js";

interface OnboardingStrategyDependencies {
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly reader: Pick<
    ReEngagementReaderPort,
    "listAcceptedFollows" | "listOnboardingCandidates" | "listTodoProgress"
  >;
  readonly preferenceReader: Pick<SchedulerPreferenceReaderPort, "getUserLocales">;
  readonly notificationPublisher: Pick<PublishNotificationBatchUseCase, "execute">;
  readonly notificationHistoryReader: Pick<
    NotificationHistoryReaderPort,
    "listAlreadyNotifiedUserIds"
  >;
  readonly logger: Pick<ApplicationLoggerPort, "log">;
}

export class SendOnboardingUseCase implements TimezoneReminderStrategyPort {
  readonly #dependencies: OnboardingStrategyDependencies;

  constructor(dependencies: OnboardingStrategyDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(timezoneContext: TimezoneContext): Promise<{ sent: number }> {
    const { timezones, today } = timezoneContext;
    const range = localDayRangeAcross(
      timezones,
      today.subtract({ days: ONBOARDING_MAX_DAY }),
      today,
    );
    if (range == null) {
      return { sent: 0 };
    }

    const sent = await sendRecipientPages(
      readRecipientPages(
        (page) =>
          this.#dependencies.reader.listOnboardingCandidates(
            { timezones, createdSince: range.since },
            page,
          ),
        ({ id }) => id,
      ),
      (users) => this.#sendPage(users, today),
    );
    if (sent > 0) {
      this.#dependencies.logger.log({
        event: ReminderLogEvent.ONBOARDING_SENT,
        timezones,
        count: sent,
      });
    }
    return { sent };
  }

  async #sendPage(
    users: readonly OnboardingCandidateReadModel[],
    today: Temporal.PlainDate,
  ): Promise<number> {
    const eligibleUsers = users.flatMap((user) => {
      const day = localDaysSince(user.createdAt, today, user.timezone);
      return isOnboardingDay(day) ? [{ user, day }] : [];
    });

    if (eligibleUsers.length === 0) {
      return 0;
    }

    // 오늘 SYSTEM_NOTICE 중복 방지
    const alreadyNotified =
      await this.#dependencies.notificationHistoryReader.listAlreadyNotifiedUserIds({
        userIds: eligibleUsers.map(({ user }) => UserId.reconstitute(user.id)),
        type: "SYSTEM_NOTICE",
        notificationDate: today,
      });

    const filteredUsers = eligibleUsers.filter(({ user }) => !alreadyNotified.has(user.id));

    if (filteredUsers.length === 0) {
      return 0;
    }

    const progressOf = await this.#readProgress(
      filteredUsers.map(({ user }) => UserId.reconstitute(user.id)),
    );
    const guided = filteredUsers.flatMap(({ user, day }) => {
      const guide = decideOnboardingGuide(day, progressOf(user.id));
      return guide == null ? [] : [{ userId: user.id, guide }];
    });
    if (guided.length === 0) {
      return 0;
    }

    const localeOf = await this.#dependencies.preferenceReader.getUserLocales(
      guided.map(({ userId }) => UserId.reconstitute(userId)),
    );
    const notifications = guided.map(({ userId, guide }) =>
      toOnboardingNotification({
        translator: this.#dependencies.translator,
        userId,
        guide,
        locale: localeOf(userId),
        today,
      }),
    );
    await this.#dependencies.notificationPublisher.execute(notifications);
    return notifications.length;
  }

  // 이미 한 일을 권하지 않으려고 적은 할 일·끝낸 할 일·친구를 묶음마다 한 번씩 읽는다
  async #readProgress(userIds: readonly UserId[]): Promise<(userId: string) => OnboardingProgress> {
    const { reader } = this.#dependencies;
    const [todoProgress, follows] = await Promise.all([
      reader.listTodoProgress(userIds),
      reader.listAcceptedFollows(userIds),
    ]);
    const todoProgressByUserId = keyBy(todoProgress, ({ userId }) => userId);
    const friendedUserIds = new Set(
      follows.flatMap(({ followerId, followingId }) => [followerId, followingId]),
    );
    return (userId) => ({
      todoCount: todoProgressByUserId[userId]?.todoCount ?? 0,
      completedCount: todoProgressByUserId[userId]?.completedCount ?? 0,
      hasFriend: friendedUserIds.has(userId),
    });
  }
}

function toOnboardingNotification({
  translator,
  userId,
  guide,
  locale,
  today,
}: {
  readonly userId: string;
  readonly guide: OnboardingGuide;
  readonly translator: Pick<MessageTranslatorPort, "translate">;
  readonly locale: SupportedLocale;
  readonly today: Temporal.PlainDate;
}): CreateNotificationData {
  const message = createOnboardingNotificationMessage({
    translator,
    ...guide,
    locale,
    variantContext: {
      campaignKey: `${SCHEDULER_CAMPAIGN_KEY.ONBOARDING}.day_${guide.day}`,
      recipientId: userId,
      occurrenceKey: today.toString(),
    },
  });

  return {
    userId,
    type: "SYSTEM_NOTICE",
    // 사용법 안내라 서비스 알림이다. 광고성 동의·참여 유도 한도를 적용하지 않으니 문구에 프로모션을 넣지 않는다
    purpose: "SCHEDULED_SERVICE",
    campaignKey: SCHEDULER_CAMPAIGN_KEY.ONBOARDING,
    variantId: message.variantId,
    title: message.title,
    body: message.body,
    copyKey: message.copyKey,
    copyFacts: message.copyFacts,
    action: { type: "DEEP_LINK", url: resolveOnboardingDeepLinkPath(guide) },
    notificationDate: today,
    metadata: { onboardingDay: guide.day },
  };
}
