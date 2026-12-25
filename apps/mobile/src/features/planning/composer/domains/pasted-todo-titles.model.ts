import { TODO_BATCH_LIMITS, TODO_LIMITS } from '@aido/api/vocabulary';
import { splitTodoTitleLines } from '@src/features/planning/todo/domains/todo.model';
import { truncateGraphemes } from '@src/shared/domains/text-limit.model';

export interface PastedTodoTitles {
  /** 줄마다 하나씩 만들 할 일 제목. 한 번에 만들 수 있는 수까지만 담는다 */
  titles: string[];
  /** 붙여넣은 글에서 할 일이 되는 줄 수. 제목 수보다 많으면 뒤의 줄은 만들지 않는다 */
  lineCount: number;
  /** 제목 한도를 넘어 뒤를 자른 줄이 있다 */
  hasShortenedTitle: boolean;
}

const BULLET = /^[-*•](?:\s+|$)/u;
// "1.5L 물"과 "12. 25. 치과"의 숫자는 번호가 아니다
const LIST_NUMBER = /^\d{1,2}(?:\)|\.(?!\d))(?!\s*\d{1,2}\.(?!\d))\s*/u;
const CHECKBOX = /^\[[ x]?\]\s*/iu;

/** 목록에서 옮긴 줄의 글머리표를 뺀다("- [ ] 우유" → "우유"). 글머리표만 있는 줄은 빈 글이다 */
export function createTitleWithoutListMarker(line: string): string {
  return line.trim().replace(BULLET, '').replace(LIST_NUMBER, '').replace(CHECKBOX, '').trim();
}

const MIN_SPLITTABLE_LINE_COUNT = 2;

/** 붙여넣은 글을 할 일 제목으로 나눈다. 할 일이 되는 줄이 하나뿐이면 나눌 것이 없어 null이다 */
export function findPastedTodoTitles(text: string): PastedTodoTitles | null {
  const lines = splitTodoTitleLines(text)
    .map(createTitleWithoutListMarker)
    .filter((line) => line !== '');
  if (lines.length < MIN_SPLITTABLE_LINE_COUNT) {
    return null;
  }
  const taken = lines.slice(0, TODO_BATCH_LIMITS.MAX_TODOS);

  return {
    titles: taken.map((line) => truncateGraphemes(line, TODO_LIMITS.TITLE_MAX_LENGTH).trimEnd()),
    lineCount: lines.length,
    hasShortenedTitle: taken.some((line) => TODO_LIMITS.TITLE_MAX_LENGTH < line.length),
  };
}
