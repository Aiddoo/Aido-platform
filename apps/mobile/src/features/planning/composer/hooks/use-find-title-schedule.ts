import { getNowInstant } from '@src/shared/date/clock';
import type { DateKey } from '@src/shared/date/date-key';
import { toHHmm } from '@src/shared/date/zoned';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useLocaleContext } from '@src/shared/hooks/use-locale-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';

import { findTitleSchedule, type TitleSchedule } from '../domains/title-schedule.model';

interface ChosenTitleReading {
  /** 글에 날짜가 없을 때 할 일이 놓이는 날 */
  startDate: DateKey;
  ignoredTexts: readonly string[];
}

/** 제목을 쓰는 순간의 오늘·지금·앱 언어로 읽는다. 시각은 렌더가 아니라 글자를 칠 때 읽는다 */
export function useFindTitleSchedule(): (
  title: string,
  chosen: ChosenTitleReading,
) => TitleSchedule | null {
  const { language } = useLocaleContext();
  const { timezone } = useDateFormatContext();
  const todayKey = useTodayKey();

  return (title, chosen) =>
    findTitleSchedule(title, {
      ...chosen,
      todayKey,
      nowTime: toHHmm(getNowInstant(), timezone),
      language,
    });
}
