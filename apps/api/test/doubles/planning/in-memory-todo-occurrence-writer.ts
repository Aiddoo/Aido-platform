import { isEmptyObject, isUndefined, omitBy } from "es-toolkit";

import type { TodoSeriesId } from "#api/modules/planning/todo-series/domain/todo-series-id.vo";
import {
  type CreatedOccurrence,
  type TodoOccurrenceDeletion,
  type TodoOccurrenceMove,
  type TodoOccurrencePatch,
  type TodoOccurrencePlan,
  type TodoOccurrenceTime,
  TodoOccurrenceWriterPort,
} from "#api/modules/planning/todos/application/ports/todo-occurrence-writer.port";
import type { TodoOccurrenceReadModel } from "#api/modules/planning/todos/application/read-models/todo-occurrence.read-model";
import { TodoId } from "#api/modules/planning/todos/domain/todo-id.vo";
import { InMemoryTodoSequence } from "#test/doubles/planning/in-memory-todo.repository";
import {
  type PlanningTodoRecord,
  createPlanningTodoRecordFixture,
} from "#test/fixtures/planning/todo-response.fixture";

export class InMemoryTodoOccurrenceWriter extends TodoOccurrenceWriterPort {
  readonly records: Map<number, PlanningTodoRecord>;
  readonly sequence: InMemoryTodoSequence;

  constructor(
    records: Map<number, PlanningTodoRecord>,
    sequence: InMemoryTodoSequence = new InMemoryTodoSequence(),
  ) {
    super();
    this.records = records;
    this.sequence = sequence;
  }

  async nextIds(count: number): Promise<TodoId[]> {
    return Array.from({ length: count }, () =>
      TodoId.reconstitute(this.sequence.nextTodoId(this.records)),
    );
  }

  async insertOccurrences(
    plans: readonly TodoOccurrencePlan[],
    series: TodoSeriesId,
    checklist: readonly { title: string }[],
  ): Promise<readonly CreatedOccurrence[]> {
    const seriesId = series.value;
    const created: CreatedOccurrence[] = [];
    for (const plan of plans) {
      const { occurrenceDate } = plan;
      const exists = [...this.records.values()].some(
        (record) => record.seriesId === seriesId && record.occurrenceDate?.equals(occurrenceDate),
      );
      if (exists) {
        continue;
      }
      const id = plan.id.value;
      this.records.set(id, {
        ...createPlanningTodoRecordFixture({ userId: plan.userId, id }),
        ...plan,
        id,
        seriesId,
        occurrenceDate,
        items: checklist.map((item, sortOrder) => ({
          id: this.sequence.nextItemId(this.records),
          title: item.title,
          completed: false,
          sortOrder,
          createdAt: plan.createdAt,
          updatedAt: plan.createdAt,
        })),
      });
      created.push({ todoId: plan.id, scheduledTime: plan.scheduledTime });
    }
    return created;
  }

  async lockOccurrencesForEdit(
    seriesIds: readonly TodoSeriesId[],
    fromDate: string,
    options: { readonly includeCompleted: boolean },
  ): Promise<readonly TodoOccurrenceReadModel[]> {
    const ids = seriesIds.map((seriesId) => seriesId.value);
    return [...this.records.values()]
      .filter(
        (record) =>
          record.seriesId != null &&
          ids.includes(record.seriesId) &&
          (options.includeCompleted || !record.completed) &&
          record.occurrenceDate !== null &&
          record.occurrenceDate.toString() >= fromDate,
      )
      .map((record) => ({
        todoId: record.id,
        seriesId: record.seriesId ?? "",
        occurrenceDate: (record.occurrenceDate ?? record.startDate).toString(),
        startDate: record.startDate.toString(),
        reminderMinutes: record.reminderMinutes,
        scheduledTime: record.scheduledTime,
        completed: record.completed,
      }))
      .sort(
        (left, right) =>
          left.occurrenceDate.localeCompare(right.occurrenceDate) || left.todoId - right.todoId,
      );
  }

  async updateFollowingOccurrences(
    seriesIds: readonly TodoSeriesId[],
    fromDate: string,
    patch: TodoOccurrencePatch,
  ): Promise<number> {
    const { categoryId, ...fields } = patch;
    const values = omitBy({ ...fields, categoryId: categoryId?.value }, isUndefined);
    if (isEmptyObject(values)) {
      return 0;
    }
    const open = await this.lockOccurrencesForEdit(seriesIds, fromDate, {
      includeCompleted: false,
    });
    for (const row of open) {
      Object.assign(this.#record(row.todoId), values);
    }
    return open.length;
  }

  async updateOccurrenceTimes(
    times: readonly TodoOccurrenceTime[],
    scheduledLocalTime: string | null,
  ): Promise<void> {
    for (const { todoId, scheduledTime } of times) {
      const record = this.#record(todoId.value);
      if (record.completed) {
        continue;
      }
      Object.assign(record, {
        scheduledLocalTime,
        scheduledTime,
        isAllDay: scheduledTime === null,
      });
    }
  }

  async reassignOccurrences(todoIds: readonly TodoId[], toSeriesId: TodoSeriesId): Promise<void> {
    for (const todoId of todoIds) {
      this.#record(todoId.value).seriesId = toSeriesId.value;
    }
  }

  async moveOccurrence(todoId: TodoId, move: TodoOccurrenceMove): Promise<void> {
    const date = Temporal.PlainDate.from(move.occurrenceDate);
    const record = this.#record(todoId.value);
    if (record.completed) {
      throw new Error("Cannot move a completed occurrence");
    }
    Object.assign(record, {
      occurrenceDate: date,
      startDate: date,
      scheduledLocalTime: move.scheduledLocalTime,
      scheduledTime: move.scheduledTime,
      isAllDay: move.scheduledTime === null,
    });
  }

  async deleteOccurrences(deletion: TodoOccurrenceDeletion): Promise<readonly number[]> {
    const { fromDate } = deletion;
    const seriesIds = deletion.seriesIds.map((seriesId) => seriesId.value);
    const ids = [...this.records.values()]
      .filter(
        (record) =>
          record.userId === deletion.userId.value &&
          record.seriesId != null &&
          seriesIds.includes(record.seriesId) &&
          (deletion.includeCompleted || !record.completed) &&
          (fromDate == null ||
            (record.occurrenceDate != null && record.occurrenceDate.toString() >= fromDate)),
      )
      .map((record) => record.id);
    for (const id of ids) {
      this.records.delete(id);
    }
    return ids;
  }

  async deletePendingOccurrences(todoIds: readonly TodoId[]): Promise<void> {
    for (const todoId of todoIds) {
      if (!this.records.get(todoId.value)?.completed) {
        this.records.delete(todoId.value);
      }
    }
  }

  #record(id: number): PlanningTodoRecord {
    const record = this.records.get(id);
    if (record === undefined) {
      throw new Error("Todo fixture is missing");
    }
    return record;
  }
}
