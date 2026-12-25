import { type SubscriptionPlanType, type SupportedLocale } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import { instantFromDate } from "#api/shared/domain/time/instant";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import type { NotificationMilestone } from "../../domain/notification-milestone.constants.js";
import type {
  NotificationMessage,
  NotificationVariantContext,
} from "./notification-copy-catalog.messages.js";
import { SYSTEM_COPY } from "./notification-copy-templates.messages.js";
import { renderNotificationTemplate } from "./notification-copy.messages.js";

interface LocalizedVariantInput {
  readonly locale: SupportedLocale;
  readonly variantContext?: NotificationVariantContext;
}

export interface WinbackNotificationInput extends LocalizedVariantInput {
  readonly stage: "day14" | "day30";
}

type OnboardingNotificationInput = LocalizedVariantInput &
  (
    | { readonly day: 0 | 2 | 3 }
    | { readonly day: 1; readonly hasTodo: boolean }
    | { readonly day: 5 | 7; readonly completedCount: number }
  );

export interface MilestoneNotificationInput {
  readonly milestone: NotificationMilestone;
  readonly locale: SupportedLocale;
}

export function createWeeklyReportNotificationMessage({
  locale,
  variantContext,
}: LocalizedVariantInput): NotificationMessage {
  return renderNotificationTemplate(SYSTEM_COPY.WEEKLY_REPORT, {
    facts: {},
    locale,
    variantContext,
  });
}

export function createMonthlyReportNotificationMessage({
  locale,
  variantContext,
}: LocalizedVariantInput): NotificationMessage {
  return renderNotificationTemplate(SYSTEM_COPY.MONTHLY_REPORT, {
    facts: {},
    locale,
    variantContext,
  });
}

export function createAiSuggestionNotificationMessage({
  locale,
}: Pick<LocalizedVariantInput, "locale">): NotificationMessage {
  return renderNotificationTemplate(SYSTEM_COPY.AI_SUGGESTION, { facts: {}, locale });
}

export function createBillingIssueNotificationMessage({
  locale,
}: Pick<LocalizedVariantInput, "locale">): NotificationMessage {
  return renderNotificationTemplate(SYSTEM_COPY.BILLING_ISSUE, { facts: {}, locale });
}

export function createPremiumGrantEndingNotificationMessage({
  locale,
}: Pick<LocalizedVariantInput, "locale">): NotificationMessage {
  return renderNotificationTemplate(SYSTEM_COPY.PREMIUM_GRANT_ENDING, { facts: {}, locale });
}

/** 할 일을 찾지 못한 정리도 결과라 알린다. 그때는 할 일이 있다고 말하지 않는다. */
export function createVoiceNoteDigestReadyNotificationMessage({
  hasTodo,
  locale,
}: Pick<LocalizedVariantInput, "locale"> & { readonly hasTodo: boolean }): NotificationMessage {
  return renderNotificationTemplate(
    hasTodo ? SYSTEM_COPY.VOICE_NOTE_DIGEST_READY : SYSTEM_COPY.VOICE_NOTE_DIGEST_READY_NO_TODO,
    { facts: {}, locale },
  );
}

export interface PremiumTrialEndingNotificationInput {
  readonly locale: SupportedLocale;
  /** 받는 사람 시간대. 남은 일수와 날짜를 이 달력으로 센다. */
  readonly timezone: string;
  /** 스토어가 알려 준 체험 끝(expiration_at_ms) */
  readonly endsAt: Date;
  readonly now: Date;
  /** 해지하지 않아 체험이 끝나면 결제가 이어지는지 */
  readonly willRenew: boolean;
  /** 체험 뒤 이어질 요금제. 모르는 상품이면 null이다. */
  readonly planType: SubscriptionPlanType | null;
  readonly variantContext?: NotificationVariantContext;
}

/** 남은 일수는 ms가 아니라 받는 사람 달력 날짜 차이로 센다(0 = 오늘, 1 = 내일). 날짜는 렌더링 때 그 달력으로 쓴다. */
function billingDayFacts(input: {
  readonly timezone: string;
  readonly at: Date;
  readonly now: Date;
}) {
  const today = localDateIn(instantFromDate(input.now), input.timezone);
  return {
    days: localDateIn(instantFromDate(input.at), input.timezone).since(today).days,
    at: input.at.toISOString(),
    timezone: input.timezone,
  };
}

/** 체험 종료 안내 */
export function createPremiumTrialEndingNotificationMessage(
  input: PremiumTrialEndingNotificationInput,
): NotificationMessage {
  const facts = billingDayFacts({ ...input, at: input.endsAt });
  return input.willRenew
    ? renderNotificationTemplate(SYSTEM_COPY.PREMIUM_TRIAL_ENDING_RENEWING, {
        facts: { ...facts, planType: input.planType },
        locale: input.locale,
        variantContext: input.variantContext,
        templateKey: "premium_trial_ending.renewing",
      })
    : renderNotificationTemplate(SYSTEM_COPY.PREMIUM_TRIAL_ENDING_CANCELLED, {
        facts,
        locale: input.locale,
        variantContext: input.variantContext,
        templateKey: "premium_trial_ending.cancelled",
      });
}

export interface PremiumRenewalUpcomingNotificationInput {
  readonly locale: SupportedLocale;
  /** 받는 사람 시간대. 남은 일수와 날짜를 이 달력으로 센다. */
  readonly timezone: string;
  /** 스토어가 알려 준 지금 기간의 끝(다음 결제 예정 시각) */
  readonly renewsAt: Date;
  readonly now: Date;
  readonly variantContext?: NotificationVariantContext;
}

/** 연간 구독 자동 갱신 안내. 금액은 국가별 스토어 가격이라 서버가 모르므로 싣지 않는다. */
export function createPremiumRenewalUpcomingNotificationMessage(
  input: PremiumRenewalUpcomingNotificationInput,
): NotificationMessage {
  return renderNotificationTemplate(SYSTEM_COPY.PREMIUM_RENEWAL_UPCOMING, {
    facts: billingDayFacts({ ...input, at: input.renewsAt }),
    locale: input.locale,
    variantContext: input.variantContext,
  });
}

/** 2년 재확인 안내. 날짜는 받는 사람 시간대로 ko "2024.11.09", en "Nov 9, 2024"다. */
export function createMarketingConsentReconfirmNotificationMessage(input: {
  readonly locale: SupportedLocale;
  readonly timezone: string;
  readonly agreedAt: Date;
}): NotificationMessage {
  return renderNotificationTemplate(SYSTEM_COPY.MARKETING_CONSENT_RECONFIRM, {
    facts: { agreedAt: input.agreedAt.toISOString(), timezone: input.timezone },
    locale: input.locale,
  });
}

export function createWinbackNotificationMessage({
  stage,
  locale,
  variantContext,
}: WinbackNotificationInput): NotificationMessage {
  const options = { facts: {}, locale, variantContext };
  return match(stage)
    .with("day14", () =>
      renderNotificationTemplate(SYSTEM_COPY.WINBACK_DAY14, {
        ...options,
        templateKey: "winback.day_14",
      }),
    )
    .with("day30", () =>
      renderNotificationTemplate(SYSTEM_COPY.WINBACK_DAY30, {
        ...options,
        templateKey: "winback.day_30",
      }),
    )
    .exhaustive();
}

export function createOnboardingNotificationMessage(
  input: OnboardingNotificationInput,
): NotificationMessage {
  const { locale, variantContext } = input;
  const options = { locale, variantContext };
  return match(input)
    .with({ day: 0 }, () =>
      renderNotificationTemplate(SYSTEM_COPY.ONBOARDING_DAY0, {
        ...options,
        facts: {},
        templateKey: "onboarding.day_0",
      }),
    )
    .with({ day: 1, hasTodo: true }, () =>
      renderNotificationTemplate(SYSTEM_COPY.ONBOARDING_DAY1_HAS_TODO, {
        ...options,
        facts: {},
        templateKey: "onboarding.day_1_has_todo",
      }),
    )
    .with({ day: 1, hasTodo: false }, () =>
      renderNotificationTemplate(SYSTEM_COPY.ONBOARDING_DAY1, {
        ...options,
        facts: {},
        templateKey: "onboarding.day_1",
      }),
    )
    .with({ day: 2 }, () =>
      renderNotificationTemplate(SYSTEM_COPY.ONBOARDING_DAY2, {
        ...options,
        facts: {},
        templateKey: "onboarding.day_2",
      }),
    )
    .with({ day: 3 }, () =>
      renderNotificationTemplate(SYSTEM_COPY.ONBOARDING_DAY3, {
        ...options,
        facts: {},
        templateKey: "onboarding.day_3",
      }),
    )
    .with({ day: 5 }, ({ completedCount }) =>
      renderNotificationTemplate(SYSTEM_COPY.ONBOARDING_DAY5, {
        ...options,
        facts: { completedCount },
        templateKey: "onboarding.day_5",
      }),
    )
    .with({ day: 7 }, ({ completedCount }) =>
      renderNotificationTemplate(SYSTEM_COPY.ONBOARDING_DAY7, {
        ...options,
        facts: { completedCount },
        templateKey: "onboarding.day_7",
      }),
    )
    .exhaustive();
}

const MILESTONE_COPY = {
  FIRST_COMPLETE: SYSTEM_COPY.MILESTONE_FIRST_COMPLETE,
  COUNT_10: SYSTEM_COPY.MILESTONE_10,
  COUNT_50: SYSTEM_COPY.MILESTONE_50,
  COUNT_100: SYSTEM_COPY.MILESTONE_100,
  STREAK_3: SYSTEM_COPY.MILESTONE_STREAK_3,
  FIRST_FRIEND: SYSTEM_COPY.MILESTONE_FIRST_FRIEND,
} satisfies Record<NotificationMilestone, unknown>;

export function createMilestoneNotificationMessage({
  milestone,
  locale,
}: MilestoneNotificationInput): NotificationMessage {
  return renderNotificationTemplate(MILESTONE_COPY[milestone], { facts: {}, locale });
}
