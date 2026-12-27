import { useFindTitleSchedule } from '@src/features/planning/todo/hooks/use-find-title-schedule';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { WordWrapText } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import { getHeardTextRuns } from '../utils/heard-text.view-model';

interface HeardTextProps extends Omit<ComponentProps<typeof WordWrapText>, 'children'> {
  children: string;
}

/** 들은 말. 휴대폰이 날짜와 시각으로 읽은 자리에 표시한다 */
export function HeardText({ children, ...textProps }: HeardTextProps) {
  const findTitleSchedule = useFindTitleSchedule();
  const startDate = useTodayKey();
  const schedule = findTitleSchedule(children, { startDate, ignoredTexts: [] });

  return (
    <WordWrapText {...textProps}>{getHeardTextRuns(children, schedule?.spans ?? [])}</WordWrapText>
  );
}
