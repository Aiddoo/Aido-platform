import type { DateKey } from '@src/shared/date/date-key';
import type { DateFormatContext } from '@src/shared/date/format/date-format';
import { formatDateKeyLabel } from '@src/shared/date/format/date-format';
import { t } from '@src/shared/i18n';
import { match } from 'ts-pattern';

import {
  DailyCompletionPolicy,
  type DailyCompletionSummary,
} from '../domains/daily-completion.model';

/** unknown 아직 모르거나 읽지 못함, empty 할 일이 없음, complete 모두 끝냄 */
export type TodoDaySummary =
  | { status: 'unknown' }
  | { status: 'empty' }
  | { status: 'complete' }
  | { status: 'remaining'; remainingCount: number };

interface DayCompletionReading {
  /** 할 일이 없는 날과 아직 받지 못한 날은 null이다 */
  completion: DailyCompletionSummary | null;
  isLoaded: boolean;
}

/** 모르는 수를 0이라고 하지 않게 받지 못한 날과 할 일이 없는 날을 나눈다 */
export function getTodoDaySummary({ completion, isLoaded }: DayCompletionReading): TodoDaySummary {
  if (!isLoaded) {
    return { status: 'unknown' };
  }
  if (completion == null || completion.totalTodos === 0) {
    return { status: 'empty' };
  }
  const remainingCount = DailyCompletionPolicy.getRemainingCount(completion);
  return remainingCount === 0 ? { status: 'complete' } : { status: 'remaining', remainingCount };
}

export interface YarnProgress {
  completedCount: number;
  remainingCount: number;
  /** 감긴 비율(0~1) */
  woundRate: number;
}

const NOTHING_TO_WIND: YarnProgress = { completedCount: 0, remainingCount: 0, woundRate: 0 };

/** 머리의 실이 보이는 진행. 모르면 null이라 실을 그리지 않는다 */
export function getYarnProgress({
  completion,
  isLoaded,
}: DayCompletionReading): YarnProgress | null {
  if (!isLoaded) {
    return null;
  }
  if (completion == null) {
    return NOTHING_TO_WIND;
  }
  return {
    completedCount: completion.completedTodos,
    remainingCount: DailyCompletionPolicy.getRemainingCount(completion),
    woundRate: completion.completionRate / 100,
  };
}

interface SummaryLabelContext {
  date: DateKey;
  todayKey: DateKey;
  dateFormat: DateFormatContext;
}

/** 머리의 한 문장. 화면에 줄여 적은 수도 스크린리더에는 그대로 읽어 준다. 모르면 아무 말도 하지 않는다 */
export function formatTodoDaySummary(
  summary: TodoDaySummary,
  { date, todayKey, dateFormat }: SummaryLabelContext,
): string | null {
  return match(summary)
    .with({ status: 'unknown' }, () => null)
    .with({ status: 'empty' }, () => t('todo:daySummary.empty'))
    .with({ status: 'complete' }, () =>
      date === todayKey
        ? t('todo:daySummary.completeToday')
        : t('todo:daySummary.completeOn', {
            date: formatDateKeyLabel(date, 'monthDay', dateFormat),
          }),
    )
    .with({ status: 'remaining' }, ({ remainingCount }) =>
      t('todo:daySummary.remainingLabel', { count: remainingCount }),
    )
    .exhaustive();
}
