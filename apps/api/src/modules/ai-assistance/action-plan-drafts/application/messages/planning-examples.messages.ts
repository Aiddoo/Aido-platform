import type { SupportedLocale } from "@aido/api/vocabulary";

import { wrapUntrusted } from "../../../ai-generations/application/messages/untrusted-input.messages.js";
import type {
  QuickPlanDraft,
  TodoActionDraft,
} from "../../../shared/domain/ai-task-outputs.constants.js";
import type {
  DateRef,
  PlanRepeatRef,
  TimeRef,
} from "../../../shared/domain/todo-draft.constants.js";
import { buildPlanningContext, type PlanningContextInput } from "./planning-context.messages.js";

/** 2026-11-05(목) 08:30 서울. 예시마다 같은 시각을 써 표현만 다르게 보이게 한다. */
const EXAMPLE_CLOCK = { now: new Date("2026-11-04T23:30:00Z"), timezone: "Asia/Seoul" } as const;

export interface QuickPlanExample extends Pick<PlanningContextInput, "categories"> {
  readonly upcomingTodos?: PlanningContextInput["upcomingTodos"];
  readonly text: string;
  readonly output: QuickPlanDraft;
}

export function dateRef(ref: Pick<DateRef, "kind"> & Partial<DateRef>): DateRef {
  const { kind, ...rest } = ref;
  return {
    kind,
    amount: null,
    weekday: null,
    weekOffset: null,
    month: null,
    day: null,
    year: null,
    ...rest,
  };
}

export function timeRef(ref: Partial<TimeRef>): TimeRef {
  return {
    hour: null,
    minute: null,
    meridiem: null,
    partOfDay: null,
    relativeMinutes: null,
    ...ref,
  };
}

export function repeatRef(
  ref: Pick<PlanRepeatRef, "pattern"> & Partial<PlanRepeatRef>,
): PlanRepeatRef {
  const { pattern, ...rest } = ref;
  return { pattern, daysOfWeek: null, monthDay: null, until: null, forDuration: null, ...rest };
}

/** 말하지 않은 칸을 null로 채운 할 일. 칸 순서는 모델이 내는 schema 순서와 같다. */
export function todoAction(
  todo: Pick<TodoActionDraft, "title" | "categoryId"> & Partial<TodoActionDraft>,
): TodoActionDraft {
  return {
    title: todo.title,
    categoryId: todo.categoryId,
    date: todo.date ?? dateRef({ kind: "NONE" }),
    endDate: todo.endDate ?? null,
    time: todo.time ?? null,
    repeat: todo.repeat ?? repeatRef({ pattern: "NONE" }),
    visibility: todo.visibility ?? null,
    priority: todo.priority ?? null,
    reminderMinutes: todo.reminderMinutes ?? null,
    items: todo.items ?? [],
    duplicateOfTodoId: todo.duplicateOfTodoId ?? null,
  };
}

/** 예시의 입력을 실제 user 턴과 같은 함수로 만들어 모양이 어긋나지 않게 한다. */
export function renderQuickPlanExamples(
  examples: readonly QuickPlanExample[],
  locale: SupportedLocale,
): string {
  return examples
    .map(({ categories, upcomingTodos = [], text, output }) =>
      [
        "<example>",
        buildPlanningContext({ ...EXAMPLE_CLOCK, categories, upcomingTodos }, locale),
        wrapUntrusted("user_input", { text }),
        `<output>${JSON.stringify(output)}</output>`,
        "</example>",
      ].join("\n"),
    )
    .join("\n\n");
}
