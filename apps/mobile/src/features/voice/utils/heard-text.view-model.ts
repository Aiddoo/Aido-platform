import type { TitleSchedule } from '@src/features/planning/todo/domains/title-schedule.model';
import type { TextRun } from '@src/shared/ui';

/** 들은 글을 휴대폰이 날짜와 시각으로 읽은 자리에서 나눈다. 자리는 앞에서부터 겹치지 않게 온다 */
export function getHeardTextRuns(text: string, spans: TitleSchedule['spans']): readonly TextRun[] {
  const runs: TextRun[] = [];
  let readUntil = 0;
  for (const { start, end } of spans) {
    if (readUntil < start) {
      runs.push({ text: text.slice(readUntil, start) });
    }
    runs.push({ text: text.slice(start, end), isHighlighted: true });
    readUntil = end;
  }
  if (readUntil < text.length) {
    runs.push({ text: text.slice(readUntil) });
  }
  return runs;
}
