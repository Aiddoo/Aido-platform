import type { TodoUpdateScope } from "@aido/api/vocabulary";

import { TodoCategoryLockKeys } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import type { ApplyFollowingTodosUpdateUseCase } from "#api/modules/planning/todo-series/application/use-cases/apply-following-todos-update.use-case";
import type { CheckTodoSeriesStartUseCase } from "#api/modules/planning/todo-series/application/use-cases/check-todo-series-start.use-case";
import type { PublishFollowingTodosUpdateUseCase } from "#api/modules/planning/todo-series/application/use-cases/publish-following-todos-update.use-case";
import type { PublishTodoSeriesStartedUseCase } from "#api/modules/planning/todo-series/application/use-cases/publish-todo-series-started.use-case";
import type { PublishTodoSeriesStoppedUseCase } from "#api/modules/planning/todo-series/application/use-cases/publish-todo-series-stopped.use-case";
import type { StartSeriesFromTodoUseCase } from "#api/modules/planning/todo-series/application/use-cases/start-series-from-todo.use-case";
import type { StopTodoSeriesUseCase } from "#api/modules/planning/todo-series/application/use-cases/stop-todo-series.use-case";
import type { UpdateFollowingTodosUseCase } from "#api/modules/planning/todo-series/application/use-cases/update-following-todos.use-case";
import type { RepeatSpec } from "#api/modules/planning/todo-series/planning-todo-series.public";
import { invalidRepeatRule } from "#api/modules/planning/todo-series/planning-todo-series.public";
import type { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import type { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { TodoId } from "../../domain/todo-id.vo.js";
import { TodoRescheduledEvent } from "../../domain/todo-rescheduled.event.js";
import type { TodoEvent } from "../../domain/todo.aggregate.js";
import type { TodoReadRepositoryPort } from "../ports/todo-read.repository.port.js";
import type { TodoReadModel } from "../read-models/todo.read-model.js";
import { todoNotFound } from "../todos.errors.js";
import { TodoLockKeys } from "../todos.lock-keys.js";
import type { ApplyTodoCompletionEffectsUseCase } from "./apply-todo-completion-effects.use-case.js";
import type { ApplyTodoEventsUseCase } from "./apply-todo-events.use-case.js";
import type { ApplyTodoUpdateUseCase, UpdateTodoData } from "./apply-todo-update.use-case.js";
import type { PublishTodoUpdateUseCase } from "./publish-todo-update.use-case.js";
import type { ResolveTodoTimezoneUseCase } from "./resolve-todo-timezone.use-case.js";
import type { UpdateTodoUseCase } from "./update-todo.use-case.js";

export interface EditTodoInput {
  readonly id: number;
  readonly userId: string;
  /** 요청의 시간대. 없거나 잘못되면 저장된 사용자 시간대로 해석한다. */
  readonly timezone: string | undefined;
  readonly scope?: TodoUpdateScope;
  /** 생략은 변경 없음, null은 이 회차 뒤로 반복 끝내기, 값은 전환이나 범위 수정의 새 규칙이다. */
  readonly repeat?: RepeatSpec | null;
  readonly checklist?: readonly { readonly title: string }[];
  readonly data: UpdateTodoData;
}

interface EditTodoDependencies {
  readonly updateTodo: Pick<UpdateTodoUseCase, "execute">;
  readonly applyTodoUpdate: Pick<ApplyTodoUpdateUseCase, "execute">;
  readonly publishTodoUpdate: Pick<PublishTodoUpdateUseCase, "execute">;
  readonly updateFollowingTodos: Pick<UpdateFollowingTodosUseCase, "execute">;
  readonly applyFollowingTodosUpdate: Pick<ApplyFollowingTodosUpdateUseCase, "execute">;
  readonly publishFollowingTodosUpdate: Pick<PublishFollowingTodosUpdateUseCase, "execute">;
  readonly checkTodoSeriesStart: Pick<CheckTodoSeriesStartUseCase, "execute">;
  readonly startSeriesFromTodo: Pick<StartSeriesFromTodoUseCase, "execute">;
  readonly publishTodoSeriesStarted: Pick<PublishTodoSeriesStartedUseCase, "execute">;
  readonly stopTodoSeries: Pick<StopTodoSeriesUseCase, "execute">;
  readonly publishTodoSeriesStopped: Pick<PublishTodoSeriesStoppedUseCase, "execute">;
  readonly todoReadRepository: Pick<TodoReadRepositoryPort, "findByIdAndUserId">;
  readonly unitOfWork: UnitOfWorkPort;
  readonly mutationLock: MutationLockPort;
  readonly timezoneResolver: Pick<ResolveTodoTimezoneUseCase, "execute">;
  readonly applyTodoEvents: Pick<ApplyTodoEventsUseCase, "execute">;
  readonly completionEffects: Pick<ApplyTodoCompletionEffectsUseCase, "execute">;
}

interface ResolvedEditTodoInput extends EditTodoInput {
  readonly timezone: string;
}

/**
 * PATCH /todos/:id 하나를 한 트랜잭션으로 처리한다. 요청 모양으로 경로를 고르고, 여러 변경이
 * 함께 오면 한 UoW에서 저장해 일부만 반영되는 일이 없게 한다. 효과는 커밋 뒤에 낸다.
 */
export class EditTodoUseCase {
  readonly #dependencies: EditTodoDependencies;

  constructor(dependencies: EditTodoDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(request: EditTodoInput): Promise<TodoReadModel> {
    const timezone = await this.#dependencies.timezoneResolver.execute(
      UserId.reconstitute(request.userId),
      request.timezone,
    );
    const input = { ...request, timezone };
    const { scope, repeat, checklist } = input;
    if (checklist != null && scope !== "THIS_AND_FOLLOWING") {
      throw invalidRepeatRule("checklist");
    }
    // oxlint-disable-next-line aido/no-strict-nullish -- repeat null은 반복 끝내기라 범위를 고른 수정이 아니다
    if (scope === "THIS_AND_FOLLOWING" && repeat !== null) {
      return this.#editFollowing(input, repeat);
    }
    if (repeat != null) {
      if (scope != null) {
        throw invalidRepeatRule("scope");
      }
      return this.#startSeries(input, repeat);
    }
    // oxlint-disable-next-line aido/no-strict-nullish -- repeat null은 반복 끝내기, undefined는 변경 없음이다
    if (repeat === null) {
      return this.#stopSeries(input);
    }
    const { id, userId, data } = input;
    return this.#dependencies.updateTodo.execute({ id, userId, timezone, scope, data });
  }

  async #editFollowing(input: ResolvedEditTodoInput, repeat: RepeatSpec | undefined) {
    const { id, userId, timezone, checklist, data } = input;
    const { updateFollowingTodos, applyFollowingTodosUpdate, applyTodoUpdate, unitOfWork } =
      this.#dependencies;
    const { startDate, endDate, completed, ...followingChanges } = data;
    const followingInput = { id, userId, timezone, ...followingChanges, repeat, checklist };
    // oxlint-disable-next-line aido/no-strict-nullish -- endDate null도 이 회차의 변경이다
    if (startDate == null && endDate === undefined && completed == null) {
      return updateFollowingTodos.execute(followingInput);
    }
    // 날짜 이동·완료는 범위와 상관없이 이 회차에만 적용한다.
    const applied = await unitOfWork.run(async () => {
      await this.#acquireLocks(id, userId);
      const following = await applyFollowingTodosUpdate.execute(followingInput);
      const thisOnly = await applyTodoUpdate.execute({
        id: following.responseTodoId,
        userId,
        timezone,
        data: { startDate, endDate, completed },
      });
      await this.#applyEvents(thisOnly.events);
      return { following, thisOnly };
    });
    await this.#dependencies.publishFollowingTodosUpdate.execute({
      edited: applied.following,
      userId,
    });
    await this.#dependencies.publishTodoUpdate.execute(applied.thisOnly);
    return this.#read(applied.following.responseTodoId, userId);
  }

  async #startSeries(input: ResolvedEditTodoInput, repeat: RepeatSpec) {
    const { id, userId, timezone, data } = input;
    const { startSeriesFromTodo, applyTodoUpdate, unitOfWork } = this.#dependencies;
    const applied = await unitOfWork.run(async () => {
      await this.#acquireLocks(id, userId);
      await this.#dependencies.checkTodoSeriesStart.execute({ todoId: id, userId });
      const updated = await applyTodoUpdate.execute({ id, userId, timezone, data });
      // 첫 회차의 예약은 전환이 새 날짜로 다시 잡는다. 옛 시각으로 예약하거나 알리지 않는다.
      const events = updated.events.filter((event) => !(event instanceof TodoRescheduledEvent));
      const started = await startSeriesFromTodo.execute({ todoId: id, userId, repeat, timezone });
      // 옛 커밋 뒤 순서와 같게 전환 뒤에 반영한다(완료와 함께 전환하면 첫 회차 예약이 취소된다)
      await this.#applyEvents(events);
      return { updated: { ...updated, events }, started };
    });
    await this.#dependencies.publishTodoUpdate.execute(applied.updated);
    await this.#dependencies.publishTodoSeriesStarted.execute(applied.started);
    return this.#read(id, userId);
  }

  async #stopSeries(input: ResolvedEditTodoInput) {
    const { id, userId, timezone, data } = input;
    const { stopTodoSeries, applyTodoUpdate, unitOfWork } = this.#dependencies;
    const applied = await unitOfWork.run(async () => {
      await this.#acquireLocks(id, userId);
      const stopped = await stopTodoSeries.execute({ todoId: id, userId });
      const updated = await applyTodoUpdate.execute({ id, userId, timezone, data });
      await this.#applyEvents(updated.events);
      return { stopped, updated };
    });
    await this.#dependencies.publishTodoSeriesStopped.execute(applied.stopped);
    await this.#dependencies.publishTodoUpdate.execute(applied.updated);
    return this.#read(id, userId);
  }

  // 완료 칸이 바뀌었으면 전용 완료 경로와 같은 스트릭·마일스톤·친구 완료 알림을 같은 트랜잭션에서 낸다
  async #applyEvents(events: readonly TodoEvent[]): Promise<void> {
    await this.#dependencies.applyTodoEvents.execute(events);
    await this.#dependencies.completionEffects.execute(events);
  }

  /** 단계마다 따로 잠그면 다른 요청과 순서가 엇갈릴 수 있어 쓸 잠금을 정렬해 한 번에 잡는다. */
  #acquireLocks(id: number, userId: string): Promise<void> {
    return this.#dependencies.mutationLock.acquire([
      TodoCategoryLockKeys.userCategories(userId),
      TodoLockKeys.sortOrder(userId),
      TodoLockKeys.todo(id),
    ]);
  }

  async #read(id: number, userId: string): Promise<TodoReadModel> {
    const response = await this.#dependencies.todoReadRepository.findByIdAndUserId(
      TodoId.reconstitute(id),
      UserId.reconstitute(userId),
    );
    if (response == null) {
      throw todoNotFound(id);
    }
    return response;
  }
}
