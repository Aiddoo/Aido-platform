import { AI_SUGGESTION_LIMITS } from "@aido/api/vocabulary";

import {
  type EntitlementReaderPort,
  premiumFeatureDenied,
} from "#api/modules/access/feature-grants/access-feature-grants.public";
import type { UserMutationLockPort } from "#api/modules/identity/users/identity-users.public";
import {
  TodoCategoryId,
  TodoCategoryLockKeys,
} from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import {
  type StagedTodoCreatorPort,
  TODO_SERIES_LIMIT_POLICY,
  TodoLockKeys,
} from "#api/modules/planning/todos/planning-todos.public";
import type { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";
import type { ClockPort } from "#api/shared/application/ports/clock.port";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { localDateIn } from "#api/shared/domain/time/timezone-name";

import type { UserLocalePreferenceReaderPort } from "../../../ai-generations/application/ports/user-locale-preference.reader.port.js";
import { SuggestionId } from "../../domain/suggestion-id.vo.js";
import type { Suggestion } from "../../domain/suggestion.aggregate.js";
import type { SuggestionAction } from "../../domain/suggestions.constants.js";
import type { SuggestionRepositoryPort } from "../ports/suggestion.repository.port.js";
import {
  invalidSuggestionDaysOfWeek,
  suggestionCategoryRequired,
  suggestionNotFound,
  suggestionPremiumRequired,
} from "../suggestions.errors.js";
import { SuggestionLogEvent } from "../suggestions.log-events.js";

export interface HandleSuggestionActionCommand {
  readonly userId: string;
  readonly suggestionId: number;
  readonly action: SuggestionAction;
  readonly categoryId?: number;
  readonly startDate?: string;
  readonly endDate?: string;
  /** 끝없이 반복한다. endDate와 함께 오지 않는다(계약이 막는다) */
  readonly repeatEnd?: "NEVER";
  /** X-Timezone 헤더. 없으면 저장된 사용자 시간대를 쓴다. */
  readonly timezone: string | undefined;
}

/** 처리한 제안. 수락이면 만든 반복 할 일 수가 함께 온다 */
export interface SuggestionActionResult {
  readonly suggestion: Suggestion;
  readonly createdTodosCount: number | null;
}

interface HandleSuggestionActionDependencies {
  readonly repository: Pick<SuggestionRepositoryPort, "findByIdAndUserId" | "save">;
  readonly todoCreator: Pick<StagedTodoCreatorPort, "stage">;
  readonly entitlementReader: Pick<EntitlementReaderPort, "canInTransaction">;
  readonly unitOfWork: Pick<UnitOfWorkPort, "run">;
  readonly userMutationLock: Pick<UserMutationLockPort, "lockById">;
  readonly mutationLock: Pick<MutationLockPort, "acquire">;
  readonly afterCommit: Pick<AfterCommitTaskRegistryPort, "register">;
  readonly localePreferenceReader: Pick<UserLocalePreferenceReaderPort, "read">;
  readonly clock: ClockPort;
  readonly logger: Pick<ApplicationLoggerPort, "log" | "warn">;
}

/**
 * 제안 수락/거절. 사용자 잠금과 최신 권한 확인 뒤 상태를 전이한다.
 * 상태 저장과 반복 할 일 생성은 한 transaction에서 성공하거나 함께 rollback되고,
 * 할 일 알림·캐시 효과는 커밋 뒤에만 실행된다.
 */
export class HandleSuggestionActionUseCase {
  readonly #dependencies: HandleSuggestionActionDependencies;

  constructor(dependencies: HandleSuggestionActionDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(command: HandleSuggestionActionCommand): Promise<SuggestionActionResult> {
    const owner = UserId.reconstitute(command.userId);
    const timezone =
      command.timezone ?? (await this.#dependencies.localePreferenceReader.read(owner)).timezone;
    const result = await this.#dependencies.unitOfWork.run(async () => {
      if (
        !(await this.#dependencies.userMutationLock.lockById(UserId.reconstitute(command.userId)))
      ) {
        throw suggestionPremiumRequired();
      }
      await this.#enforcePremium(command.userId);
      const suggestionId = SuggestionId.reconstitute(command.suggestionId);
      const suggestion = await this.#dependencies.repository.findByIdAndUserId(suggestionId, owner);
      if (suggestion == null) {
        throw suggestionNotFound(suggestionId);
      }
      const now = this.#dependencies.clock.now();
      if (command.action === "dismiss") {
        suggestion.dismiss(now);
        await this.#dependencies.repository.save(suggestion);
        return { suggestion, createdTodosCount: null };
      }
      return this.#accept(command, suggestion, { now, timezone });
    });
    if (result.createdTodosCount != null) {
      this.#dependencies.logger.log({
        event: SuggestionLogEvent.ACCEPTED,
        suggestionId: command.suggestionId,
        userId: command.userId,
        createdTodosCount: result.createdTodosCount,
      });
    }
    return result;
  }

  async #accept(
    command: HandleSuggestionActionCommand,
    suggestion: Suggestion,
    at: { readonly now: Temporal.Instant; readonly timezone: string },
  ): Promise<SuggestionActionResult> {
    // 상태·만료 오류가 요청의 수락 데이터 오류보다 먼저 반환되는 계약을 유지한다.
    suggestion.accept(at.now);
    if (command.categoryId == null || command.categoryId === 0) {
      throw suggestionCategoryRequired();
    }
    const weekdays = suggestion.daysOfWeek;
    if (weekdays == null) {
      throw invalidSuggestionDaysOfWeek();
    }
    // 반복은 사용자 로컬 "오늘"부터 시작해야 KST 새벽·미주 저녁 수락이 하루 밀리지 않는다.
    const localToday = localDateIn(at.now, at.timezone);
    const startDate = command.startDate ?? localToday.toString();
    const { end, seriesLimit } = resolveSuggestionRepeat(command, localToday);
    await this.#dependencies.repository.save(suggestion);
    await this.#dependencies.mutationLock.acquire([
      TodoCategoryLockKeys.userCategories(command.userId),
      TodoLockKeys.sortOrder(command.userId),
    ]);
    // 같은 UoW에 참여하므로 생성이 실패하면 상태 갱신도 함께 rollback된다.
    const staged = await this.#dependencies.todoCreator.stage({
      userId: UserId.reconstitute(command.userId),
      title: suggestion.title,
      categoryId: TodoCategoryId.reconstitute(command.categoryId),
      startDate: Temporal.PlainDate.from(startDate),
      scheduledTime: suggestion.scheduledTime,
      timezone: at.timezone,
      repeat: {
        frequency: "WEEKLY",
        interval: 1,
        weekdays: [...weekdays],
        end,
      },
      seriesLimit,
    });
    this.#dependencies.afterCommit.register(staged.afterCommit);
    return { suggestion, createdTodosCount: staged.todos.length };
  }

  async #enforcePremium(userId: string): Promise<void> {
    if (
      !(await this.#dependencies.entitlementReader.canInTransaction(
        UserId.reconstitute(userId),
        "AI_SUGGESTION",
      ))
    ) {
      this.#dependencies.logger.warn({ event: SuggestionLogEvent.PREMIUM_DENIED, userId });
      throw premiumFeatureDenied("AI_SUGGESTION");
    }
  }
}

function resolveSuggestionRepeat(
  { repeatEnd, endDate }: HandleSuggestionActionCommand,
  localToday: Temporal.PlainDate,
) {
  if (repeatEnd != null) {
    return { end: { type: repeatEnd }, seriesLimit: TODO_SERIES_LIMIT_POLICY.STANDARD } as const;
  }
  const defaultEndDate = localToday.add({ weeks: AI_SUGGESTION_LIMITS.DEFAULT_RECURRING_WEEKS });
  return {
    end: { type: "UNTIL", date: endDate ?? defaultEndDate.toString() },
    seriesLimit: TODO_SERIES_LIMIT_POLICY.LEGACY_RECURRING,
  } as const;
}
