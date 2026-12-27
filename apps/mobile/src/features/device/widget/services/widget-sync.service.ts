import type { TimeFormat } from '@aido/api/vocabulary';
import type { DateKey } from '@src/shared/date/date-key';
import type { Instant } from '@src/shared/date/instant';
import { toError } from '@src/shared/errors';
import type { ResolvedLanguage } from '@src/shared/preferences/language.preference';

import {
  toLoggedOutWidgetDay,
  toWidgetDay,
  type WidgetDaySummaries,
  type WidgetSummaryInput,
} from '../apis/widget-snapshot.mapper';
import type { WidgetDayCompletion } from '../domains/widget-snapshot.model';
import type { WidgetDay, WidgetDaysSnapshot } from '../schemas/widget-day-payload.schema';
import { getWidgetCompletions } from '../utils/calendar-widget.view-model';
import { getWidgetStrings, type WidgetTranslateFn } from '../utils/widget-snapshot.view-model';
import { getWidgetYearCompleteDates } from '../utils/year-widget.view-model';

/** 홈 화면 위젯에 스냅숏을 쓰는 곳 */
export interface WidgetBridge {
  writeSnapshot(snapshot: WidgetDaysSnapshot): Promise<void>;
}

export interface WidgetSnapshotContext {
  t: WidgetTranslateFn;
  locale: ResolvedLanguage;
  now: Instant;
  /** 쓰기 시점의 기기 시간대. 표시 내용이 같아도 바뀌면 위젯이 날을 넘길 자정을 다시 써야 한다 */
  timezone: string;
  timeFormat: TimeFormat;
  /** 위젯이 보이는 주와 달의 완료 기록. 아직 받지 못했으면 생략한다 */
  completions?: readonly WidgetDayCompletion[];
  /** 올해 다 한 날. 아직 받지 못했으면 생략하고, 올해 위젯은 앞서 쓴 그림으로 남는다 */
  yearCompleteDates?: readonly DateKey[];
}

/** 쓰기는 앱 인증·시작을 막지 않도록 던지지 않고 결과로 알린다. 보고는 부른 훅이 한다 */
export type WidgetSyncResult =
  | { status: 'written'; snapshot: WidgetDaysSnapshot }
  | { status: 'unchanged' }
  | { status: 'superseded' }
  | { status: 'failed'; error: Error };

export class WidgetSyncService {
  readonly #bridge: WidgetBridge;
  #pendingWrite: Promise<unknown> = Promise.resolve();
  #generation = 0;
  #lastSnapshotKey: string | null = null;

  constructor(bridge: WidgetBridge) {
    this.#bridge = bridge;
  }

  syncSummary = (
    { today, tomorrow }: WidgetDaySummaries,
    context: WidgetSnapshotContext,
  ): Promise<WidgetSyncResult> =>
    this.#scheduleWrite(() => {
      const todayDay = this.#toDay(today, context);
      return { days: tomorrow == null ? [todayDay] : [todayDay, this.#toDay(tomorrow, context)] };
    }, context.timezone);

  syncLoggedOut = (localDate: DateKey, context: WidgetSnapshotContext): Promise<WidgetSyncResult> =>
    this.#scheduleWrite(() => {
      const strings = getWidgetStrings(context.t, { currentStreak: 0, yearCompleteDays: 0 });
      return { days: [toLoggedOutWidgetDay(localDate, { ...context, strings })] };
    }, context.timezone);

  // 위젯은 번역하지 못해 그날의 문구를 view-model로 구워 담는다
  #toDay = (summary: WidgetSummaryInput, context: WidgetSnapshotContext): WidgetDay => {
    const yearCompleteDates =
      context.yearCompleteDates == null
        ? null
        : getWidgetYearCompleteDates(summary, context.yearCompleteDates);
    const strings = getWidgetStrings(context.t, {
      currentStreak: summary.currentStreak,
      yearCompleteDays: yearCompleteDates?.length ?? 0,
    });

    return toWidgetDay(
      summary,
      {
        completions: getWidgetCompletions(summary, context.completions ?? []),
        yearCompleteDates,
      },
      { ...context, strings },
    );
  };

  #scheduleWrite = (
    createSnapshot: () => WidgetDaysSnapshot,
    timezone: string,
  ): Promise<WidgetSyncResult> => {
    const generation = ++this.#generation;

    // 쓰기를 한 줄로 세워, 쓰던 계정의 스냅숏이 로그아웃 뒤에 덮지 못하게 한다
    const write = this.#pendingWrite.then(async (): Promise<WidgetSyncResult> => {
      if (generation !== this.#generation) {
        return { status: 'superseded' };
      }

      try {
        const snapshot = createSnapshot();
        const snapshotKey = JSON.stringify({ snapshot, timezone });
        if (snapshotKey === this.#lastSnapshotKey) {
          return { status: 'unchanged' };
        }

        await this.#bridge.writeSnapshot(snapshot);
        this.#lastSnapshotKey = snapshotKey;
        return { status: 'written', snapshot };
      } catch (error) {
        return { status: 'failed', error: toError(error) };
      }
    });
    this.#pendingWrite = write;

    return write;
  };
}
