import { useErrorReporter, useWidgetSyncService } from '@src/bootstrap/providers/di-context';
import type { ErrorReporter } from '@src/core/ports/error-reporter';
import {
  selectTimeFormat,
  useGetTimeFormatQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import type {
  CompletionsByDate,
  DailyCompletionRange,
} from '@src/features/planning/todo/domains/daily-completions.model';
import type { TodoSummary } from '@src/features/planning/todo/domains/todo-summary.model';
import {
  useGetDailyCompletionsInRangeQueriesOptions,
  useGetTodoSummaryQueryOptions,
  useGetYearlyCompletionsQueryOptions,
} from '@src/features/planning/todo/queries/todo.queries';
import { getNowInstant } from '@src/shared/date/clock';
import {
  addDaysToDateKey,
  getCalendarWeek,
  getMonthEndDateKey,
  getMonthStartDateKey,
  getYearStartDateKey,
  type DateKey,
} from '@src/shared/date/date-key';
import type { TimeFormat } from '@src/shared/date/format/date-format';
import { reportUnexpectedError } from '@src/shared/errors';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { i18n } from '@src/shared/i18n';
import { toResolvedLanguage } from '@src/shared/preferences/language.preference';
import { useLocalDate } from '@src/shared/providers/local-date-provider';
import { useQueries, useQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { useEffect, useEffectEvent } from 'react';
import { match } from 'ts-pattern';

import { WIDGET_TOP_TODOS_LIMIT } from '../constants/widget.constants';
import { createWidgetDayCompletion } from '../domains/widget-snapshot-day.model';
import type {
  WidgetSnapshotContext,
  WidgetSyncResult,
  WidgetSyncService,
} from '../services/widget-sync.service';
import type { WidgetTranslateFn } from '../utils/widget-snapshot.view-model';

export type WidgetSyncAuthState = 'authenticated' | 'unauthenticated' | 'resolving';

function translate(...[key, params]: Parameters<WidgetTranslateFn>): ReturnType<WidgetTranslateFn> {
  return i18n.t(key, params ?? {});
}

function buildContext({
  timezone,
  timeFormat,
  completions,
  yearCompletions,
}: Pick<
  LatestWidgetSnapshot,
  'timezone' | 'timeFormat' | 'completions' | 'yearCompletions'
>): WidgetSnapshotContext {
  return {
    t: translate,
    locale: toResolvedLanguage(i18n.language),
    now: getNowInstant(),
    timezone,
    timeFormat,
    ...(completions != null && {
      completions: Object.values(completions).map(({ date, isComplete }) =>
        createWidgetDayCompletion(date, isComplete),
      ),
    }),
    ...(yearCompletions != null && {
      yearCompleteDates: Object.values(yearCompletions)
        .filter(({ isComplete }) => isComplete)
        .map(({ date }) => date),
    }),
  };
}

/** 오늘이 든 주와, 오늘과 내일이 든 달. 말일에는 자정 뒤에 그릴 다음 달도 든다 */
function getCompletionRange(today: DateKey, tomorrow: DateKey): DailyCompletionRange {
  const week = getCalendarWeek(today);
  const monthStart = getMonthStartDateKey(today);
  const monthEnd = getMonthEndDateKey(tomorrow);

  return {
    startDate: monthStart < week.startDateKey ? monthStart : week.startDateKey,
    endDate: monthEnd < week.endDateKey ? week.endDateKey : monthEnd,
  };
}

interface LatestWidgetSnapshot {
  authState: WidgetSyncAuthState;
  userId: string | null;
  date: DateKey;
  timezone: string;
  tomorrowDate: DateKey;
  data: TodoSummary | undefined;
  tomorrowData: TodoSummary | undefined;
  completions: CompletionsByDate | undefined;
  yearCompletions: CompletionsByDate | undefined;
  timeFormat: TimeFormat;
}

type WidgetSyncMethod = 'syncSummary' | 'syncLoggedOut';

function syncLatest(
  widgetSyncService: WidgetSyncService,
  latest: LatestWidgetSnapshot,
): { method: WidgetSyncMethod; result: Promise<WidgetSyncResult> } | null {
  if (latest.authState === 'unauthenticated') {
    return {
      method: 'syncLoggedOut',
      result: widgetSyncService.syncLoggedOut(latest.date, buildContext(latest)),
    };
  }
  if (
    latest.authState !== 'authenticated' ||
    latest.userId == null ||
    latest.data?.date !== latest.date
  ) {
    return null;
  }
  return {
    method: 'syncSummary',
    result: widgetSyncService.syncSummary(
      {
        today: latest.data,
        // 서버가 아직 같은 날짜를 돌려주지 않으면 내일 day 없이 쓰고 자정부터 stale을 보인다.
        ...(latest.tomorrowData?.date === latest.tomorrowDate && { tomorrow: latest.tomorrowData }),
      },
      buildContext(latest),
    ),
  };
}

function reportWidgetSync(
  errorReporter: ErrorReporter,
  method: WidgetSyncMethod,
  result: WidgetSyncResult,
): void {
  match(result)
    .with({ status: 'written' }, ({ snapshot: { days } }) =>
      errorReporter.addBreadcrumb({
        category: 'widget',
        message: 'widget snapshot synced',
        data: {
          date: days[0].date,
          state: days[0].state,
          total: days[0].totalTodos,
          dayCount: days.length,
        },
      }),
    )
    .with({ status: 'failed' }, ({ error }) =>
      reportUnexpectedError(errorReporter, error, 'widget', { method }),
    )
    .with({ status: 'unchanged' }, { status: 'superseded' }, noop)
    .exhaustive();
}

export function useWidgetSnapshotSync(authState: WidgetSyncAuthState): void {
  const widgetSyncService = useWidgetSyncService();
  const errorReporter = useErrorReporter();
  const date = useTodayKey();
  const { currentTimezone } = useLocalDate();
  const userId = useMyAccountId({ isEnabled: authState === 'authenticated' });
  const tomorrowDate = addDaysToDateKey(date, 1);
  const isUserDataEnabled = userId != null;
  const todayQueryOptions = useGetTodoSummaryQueryOptions({
    date,
    userId,
    limit: WIDGET_TOP_TODOS_LIMIT,
  });
  const tomorrowQueryOptions = useGetTodoSummaryQueryOptions({
    date: tomorrowDate,
    userId,
    limit: WIDGET_TOP_TODOS_LIMIT,
  });
  const [{ data }, { data: tomorrowData }] = useQueries({
    queries: [todayQueryOptions, tomorrowQueryOptions],
  });
  const completionsOptions = useGetDailyCompletionsInRangeQueriesOptions(
    getCompletionRange(date, tomorrowDate),
  );
  const completions = useQueries({
    queries: completionsOptions.queries.map((options) => ({
      ...options,
      enabled: isUserDataEnabled,
      throwOnError: false,
    })),
    combine: completionsOptions.combine,
  });
  // 요약 다음에 받아 앱을 켜는 순간의 조회를 늘리지 않는다
  const { data: yearCompletions } = useQuery({
    ...useGetYearlyCompletionsQueryOptions({ year: getYearStartDateKey(date) }),
    enabled: isUserDataEnabled && data != null,
    throwOnError: false,
  });
  const { data: timeFormat = selectTimeFormat(undefined) } = useQuery({
    ...useGetTimeFormatQueryOptions(),
    enabled: isUserDataEnabled,
    // 전 화면 위의 백그라운드 조회라 실패를 ErrorBoundary로 보내지 않는다. 실패하면 기본 표기로 쓴다
    throwOnError: false,
  });

  const syncCurrent = useEffectEvent(() => {
    const sync = syncLatest(widgetSyncService, {
      authState,
      userId,
      date,
      timezone: currentTimezone,
      tomorrowDate,
      data,
      tomorrowData,
      completions,
      yearCompletions,
      timeFormat,
    });
    // 위젯·관측 실패가 인증 흐름으로 번지지 않게 보고 실패도 삼킨다
    sync?.result.then((result) => reportWidgetSync(errorReporter, sync.method, result)).catch(noop);
  });

  useEffect(() => {
    syncCurrent();
  }, [
    authState,
    data,
    tomorrowData,
    completions,
    yearCompletions,
    timeFormat,
    date,
    tomorrowDate,
    currentTimezone,
    userId,
  ]);

  useEffect(() => {
    const handleLanguageChanged = () => {
      syncCurrent();
    };

    i18n.on('languageChanged', handleLanguageChanged);
    return () => i18n.off('languageChanged', handleLanguageChanged);
  }, []);
}
