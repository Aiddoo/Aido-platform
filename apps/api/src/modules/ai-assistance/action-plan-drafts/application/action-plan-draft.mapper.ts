import {
  ACTION_PLAN_LIMITS,
  MEMO_LIMITS,
  TODO_ITEM_LIMITS,
  TODO_LIMITS,
  TODO_REMINDER_LIMITS,
} from "@aido/api/vocabulary";
import { uniq, uniqBy } from "es-toolkit";

import { truncateGraphemes } from "#api/shared/domain/utils/grapheme.util";

import { removeInvisibleCharacters } from "../../ai-generations/application/messages/untrusted-input.messages.js";
import { cleanTitle } from "../../parsed-drafts/application/todo-draft.mapper.js";
import type {
  MemoActionDraft,
  QuickPlanDraft,
  TodoActionDraft,
  VoiceNoteDigestDraft,
} from "../../shared/domain/ai-task-outputs.constants.js";
import type { DateRef, RepeatPattern } from "../../shared/domain/todo-draft.constants.js";
import type {
  ActionPlanWarning,
  NormalizedActionPlan,
  NormalizedVoiceNoteDigest,
  PlannedMemoDraft,
  PlannedTodoDraft,
} from "../domain/action-plan-drafts.constants.js";

export interface ActionPlanNormalizeContext {
  /** 사용자가 가진 카테고리 id. 목록에 없는 id는 null(앱이 현재 카테고리를 쓴다)로 바꾼다. */
  readonly ownedCategoryIds: ReadonlySet<number>;
  /** 프롬프트에 준 다가오는 할 일 id. 겹침 표시는 이 안의 id만 남긴다. */
  readonly upcomingTodoIds: ReadonlySet<number>;
  /** 메모가 있는 앱인지. 아니면 적어 달라고 한 말이 사라지지 않게 할 일 한 줄로 바꾼다. */
  readonly keepsMemoCard: boolean;
}

export interface VoiceNoteDigestNormalizeContext extends ActionPlanNormalizeContext {
  /** 프롬프트에 준 번호 붙인 문장 수. 범위 밖 문장 번호는 null로 바꾼다. */
  readonly sentenceCount: number;
}

/** 날짜를 말하지 않은 할 일. 서버가 말한 날로 계산한다. */
const UNSTATED_DATE: DateRef = {
  kind: "NONE",
  amount: null,
  weekday: null,
  weekOffset: null,
  month: null,
  day: null,
  year: null,
};

/** 하루짜리 회차로 반복되는 표현. 이 경우 기간(endDate)을 쓰지 않는다. */
const NON_REPEATING_PATTERNS: ReadonlySet<RepeatPattern> = new Set(["NONE", "UNSUPPORTED"]);

function cleanText(value: string, maxLength: number): string {
  return truncateGraphemes(removeInvisibleCharacters(value).trim(), maxLength);
}

/** 알릴 수 없는 분은 버린다. 남는 것이 없으면 꺼 달라는 뜻이 아니라 기본 알림이다. */
function normalizeReminderMinutes(minutes: readonly number[] | null): number[] | null {
  if (minutes == null || minutes.length === 0) {
    return minutes == null ? null : [];
  }
  const { MIN_MINUTES, MAX_MINUTES, MAX_COUNT } = TODO_REMINDER_LIMITS;
  const known = uniq(minutes).filter(
    (minute) => Number.isInteger(minute) && MIN_MINUTES <= minute && minute <= MAX_MINUTES,
  );
  return known.length === 0 ? null : known.slice(0, MAX_COUNT);
}

function normalizeTodo(
  titled: { readonly action: TodoActionDraft; readonly title: string },
  context: ActionPlanNormalizeContext,
  warnings: ActionPlanWarning[],
): PlannedTodoDraft {
  const { action, title } = titled;
  const categoryId =
    action.categoryId != null && context.ownedCategoryIds.has(action.categoryId)
      ? action.categoryId
      : null;
  if (action.categoryId != null && categoryId == null) {
    warnings.push("UNKNOWN_CATEGORY");
  }
  const duplicateOfTodoId =
    action.duplicateOfTodoId != null && context.upcomingTodoIds.has(action.duplicateOfTodoId)
      ? action.duplicateOfTodoId
      : null;
  if (action.duplicateOfTodoId != null && duplicateOfTodoId == null) {
    warnings.push("UNKNOWN_DUPLICATE");
  }
  const repeats = !NON_REPEATING_PATTERNS.has(action.repeat.pattern);
  if (repeats && action.endDate != null && action.endDate.kind !== "NONE") {
    warnings.push("REPEAT_WITH_END_DATE");
  }
  const items = uniq(action.items.map(cleanTitle)).filter((item) => item !== "" && item !== title);
  if (items.length > TODO_ITEM_LIMITS.MAX_PER_TODO) {
    warnings.push("ITEMS_TRUNCATED");
  }
  return {
    title,
    categoryId,
    schedule: {
      date: action.date,
      endDate: repeats ? null : action.endDate,
      time: action.time,
      repeat: action.repeat,
    },
    visibility: action.visibility,
    priority: action.priority ?? "NONE",
    reminderMinutes: normalizeReminderMinutes(action.reminderMinutes),
    items: items.slice(0, TODO_ITEM_LIMITS.MAX_PER_TODO),
    duplicateOfTodoId,
  };
}

function normalizeMemo(action: MemoActionDraft): PlannedMemoDraft | null {
  const content = cleanText(action.content, MEMO_LIMITS.MAX_CONTENT_LENGTH);
  if (content === "") {
    return null;
  }
  const title = cleanTitle(action.title);
  return { title: title === "" ? cleanTitle(content.split("\n")[0] ?? "") : title, content };
}

/** 한 줄이면 말한 내용이 그대로 제목이다. 여러 줄이거나 제목 상한보다 길면 메모 제목을 쓴다. */
function memoToTodo(memo: PlannedMemoDraft): PlannedTodoDraft {
  const isWholeTitle =
    !memo.content.includes("\n") && memo.content.length <= TODO_LIMITS.TITLE_MAX_LENGTH;
  return {
    title: isWholeTitle ? cleanTitle(memo.content) : memo.title,
    categoryId: null,
    schedule: {
      date: UNSTATED_DATE,
      endDate: null,
      time: null,
      repeat: {
        pattern: "NONE",
        daysOfWeek: null,
        monthDay: null,
        until: null,
        forDuration: null,
      },
    },
    visibility: null,
    priority: "NONE",
    reminderMinutes: null,
    items: [],
    duplicateOfTodoId: null,
  };
}

/**
 * 모델이 낸 계획을 적용 가능한 초안으로 맞춘다. 할 일은 말한 순서대로 앞의 ACTION_PLAN_LIMITS.MAX_TODOS개만
 * 두고, 내용이 빈 메모는 버린다. 메모가 없는 앱이면 메모를 할 일 한 줄로 바꾼다. 모르는 카테고리·겹침 id는 null로 바꾸고, 반복이면 기간을 버린다.
 * 빈 계획은 호출부가 차감하지 않고 환불한다.
 */
export function normalizeActionPlan(
  draft: QuickPlanDraft,
  context: ActionPlanNormalizeContext,
): NormalizedActionPlan {
  const warnings: ActionPlanWarning[] = [];
  const titled = draft.todos.map((action) => ({
    action,
    title: cleanTitle(action.title),
  }));
  const todoActions = titled.filter(({ title }) => title !== "");
  if (todoActions.length < titled.length) {
    warnings.push("EMPTY_TITLE");
  }
  if (todoActions.length > ACTION_PLAN_LIMITS.MAX_TODOS) {
    warnings.push("TODOS_TRUNCATED");
  }
  const todos = todoActions
    .slice(0, ACTION_PLAN_LIMITS.MAX_TODOS)
    .map((titledAction) => normalizeTodo(titledAction, context, warnings));
  const memo = draft.memo == null ? null : normalizeMemo(draft.memo);
  const omittedTodoCount = Math.max(todoActions.length - ACTION_PLAN_LIMITS.MAX_TODOS, 0);
  if (memo == null || context.keepsMemoCard) {
    return { todos, memo, omittedTodoCount, warnings };
  }
  return todos.length < ACTION_PLAN_LIMITS.MAX_TODOS
    ? { todos: [...todos, memoToTodo(memo)], memo: null, omittedTodoCount, warnings }
    : { todos, memo: null, omittedTodoCount: omittedTodoCount + 1, warnings };
}

export function isEmptyActionPlan(plan: NormalizedActionPlan): boolean {
  return plan.todos.length === 0 && plan.memo == null;
}

/**
 * 녹음 정리 초안. 제목·요약·핵심 포인트는 길이·개수 상한으로 자르고, 핵심 포인트의 문장 번호는
 * 준 문장 범위 안의 정수만 남긴다(모델이 시각을 지어내지 않게 서버가 번호로 시각을 찾는다).
 */
export function normalizeVoiceNoteDigest(
  draft: VoiceNoteDigestDraft,
  context: VoiceNoteDigestNormalizeContext,
): NormalizedVoiceNoteDigest {
  const keyPoints = uniqBy(
    draft.keyPoints
      .map((point) => ({
        text: cleanText(point.text, ACTION_PLAN_LIMITS.DIGEST_KEY_POINT_MAX_LENGTH),
        sentenceIndex:
          point.sentenceIndex != null &&
          Number.isInteger(point.sentenceIndex) &&
          0 <= point.sentenceIndex &&
          point.sentenceIndex < context.sentenceCount
            ? point.sentenceIndex
            : null,
      }))
      .filter((point) => point.text !== ""),
    (point) => point.text,
  ).slice(0, ACTION_PLAN_LIMITS.DIGEST_MAX_KEY_POINTS);
  return {
    title: cleanText(draft.title, ACTION_PLAN_LIMITS.DIGEST_TITLE_MAX_LENGTH).replaceAll(
      /\s+/g,
      " ",
    ),
    summary: cleanText(draft.summary, ACTION_PLAN_LIMITS.DIGEST_SUMMARY_MAX_LENGTH),
    keyPoints,
    plan: normalizeActionPlan(draft, context),
  };
}

/** 정리할 내용과 계획이 모두 없으면 사용량을 차감하지 않는다. */
export function isEmptyVoiceNoteDigest(digest: NormalizedVoiceNoteDigest): boolean {
  return digest.summary === "" && digest.keyPoints.length === 0 && isEmptyActionPlan(digest.plan);
}
