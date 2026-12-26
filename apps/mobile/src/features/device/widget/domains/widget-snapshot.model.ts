import { timeOfDaySchema } from '@aido/api/common';
import { dateKeySchema, type DateKey } from '@src/shared/date/date-key';
import { orderBy } from 'es-toolkit';
import { z } from 'zod';

/** 위젯 렌더 시점의 표시 상태 — 스냅샷 상태에 자정 경과(stale)를 더한 판정 결과 */
export const widgetSnapshotStatusSchema = z.enum(['data', 'empty', 'loggedOut', 'stale']);
export type WidgetSnapshotStatus = z.infer<typeof widgetSnapshotStatusSchema>;

/** 할 일 하나에서 차례를 정하는 데 쓰는 칸 */
export const widgetTodoSchema = z.object({
  completed: z.boolean(),
  /** 고른 시각(HH:mm) */
  scheduledLocalTime: timeOfDaySchema.nullable(),
});

/** 달력에 표시할 할 일이 있던 날. complete는 앱 달력이 다 한 날로 보는 날이다 */
export const widgetDayCompletionSchema = z.object({
  date: dateKeySchema,
  status: z.enum(['complete', 'remaining']),
});
export type WidgetDayCompletion = z.infer<typeof widgetDayCompletionSchema>;

/** 하루치 위젯 표시. 무엇을 보일지 정하는 칸만 둔다(문구와 제목은 저장 모양이 더한다) */
export const widgetSnapshotDaySchema = z.object({
  /** data: 그날 할 일 있음 · empty: 로그인했으나 그날 할 일 없음 · loggedOut: 비로그인 */
  state: widgetSnapshotStatusSchema.exclude(['stale']),
  /** 이 day가 설명하는 로컬 날짜 — 렌더 시점 오늘 key와 비교한다 */
  date: dateKeySchema,
  totalTodos: z.int().min(0),
  completedTodos: z.int().min(0),
  topTodos: z.array(widgetTodoSchema),
  /** 그 달의 완료 기록. 할 일이 없는 날은 빠진다 */
  completions: z.array(widgetDayCompletionSchema),
});
type WidgetSnapshotDay = z.infer<typeof widgetSnapshotDaySchema>;

/** 내일 day를 함께 두어 자정이 지나면 앱을 열기 전에도 새 날짜를 보인다 */
export const widgetSnapshotSchema = z.object({
  days: z.union([
    z.tuple([widgetSnapshotDaySchema]),
    z.tuple([widgetSnapshotDaySchema, widgetSnapshotDaySchema]),
  ]),
});
export type WidgetSnapshot = z.infer<typeof widgetSnapshotSchema>;

/** 위젯이 그대로 적는 가장 큰 남은 수. 세 자리부터는 제목과 시각의 자리를 밀어낸다 */
const REMAINING_COUNT_LIMIT = 99;

interface WidgetRemaining {
  /** 한도까지만 센 수 */
  count: number;
  isOverLimit: boolean;
}

interface WidgetDaySelection<Day extends WidgetSnapshotDay> {
  day: Day;
  status: WidgetSnapshotStatus;
}

export const WidgetSnapshotPolicy = {
  isLoggedOut(snapshot: WidgetSnapshot): boolean {
    return snapshot.days[0].state === 'loggedOut';
  },

  getDay<Snapshot extends WidgetSnapshot>(
    snapshot: Snapshot,
    todayLocalDate: DateKey,
  ): WidgetDaySelection<Snapshot['days'][number]> {
    const days: readonly Snapshot['days'][number][] = snapshot.days;
    const [firstDay] = snapshot.days;
    if (this.isLoggedOut(snapshot)) {
      return { day: firstDay, status: 'loggedOut' };
    }

    const today = days.find((day) => day.date === todayLocalDate);
    if (today == null) {
      return { day: firstDay, status: 'stale' };
    }
    return { day: today, status: today.state };
  },

  /** 소유자를 모르는 개인 목록은 추측해 보여주지 않고 stale로 표시한다. */
  getDayForOwner<Snapshot extends WidgetSnapshot>(
    snapshot: Snapshot,
    todayLocalDate: DateKey,
    ownerId: string | null,
  ): WidgetDaySelection<Snapshot['days'][number]> {
    if (ownerId == null && !this.isLoggedOut(snapshot)) {
      return { day: snapshot.days[0], status: 'stale' };
    }
    return this.getDay(snapshot, todayLocalDate);
  },
};

export const WidgetSnapshotDayPolicy = {
  getRemaining(day: WidgetSnapshotDay): WidgetRemaining {
    const count = Math.max(0, day.totalTodos - day.completedTodos);
    return {
      count: Math.min(count, REMAINING_COUNT_LIMIT),
      isOverLimit: REMAINING_COUNT_LIMIT < count,
    };
  },

  isAllDone(day: WidgetSnapshotDay): boolean {
    return 0 < day.totalTodos && this.getRemaining(day).count === 0;
  },

  /** 끝내지 않은 것이 먼저이고 그 안에서 시각이 이른 순서다. 시각이 없으면 뒤이고 받은 순서를 지킨다 */
  getTodosInOrder<Day extends WidgetSnapshotDay>(day: Day): Day['topTodos'][number][] {
    const todos: readonly Day['topTodos'][number][] = day.topTodos;
    return orderBy(
      todos,
      [
        (todo) => todo.completed,
        (todo) => todo.scheduledLocalTime == null,
        (todo) => todo.scheduledLocalTime ?? '',
      ],
      ['asc', 'asc', 'asc'],
    );
  },

  getCompleteDates(day: WidgetSnapshotDay): DateKey[] {
    return day.completions
      .filter((completion) => completion.status === 'complete')
      .map((completion) => completion.date);
  },
};
