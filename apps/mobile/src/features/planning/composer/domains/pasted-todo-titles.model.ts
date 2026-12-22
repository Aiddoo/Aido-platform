import { TODO_BATCH_LIMITS, TODO_LIMITS } from '@aido/api/vocabulary';
import { truncateGraphemes } from '@src/shared/domains/text-limit.model';

export interface PastedTodoTitles {
  /** 줄마다 하나씩 만들 할 일 제목. 한 번에 만들 수 있는 수까지만 담는다 */
  titles: string[];
  /** 붙여넣은 글에서 할 일이 되는 줄 수. 제목 수보다 많으면 뒤의 줄은 만들지 않는다 */
  lineCount: number;
  /** 제목 한도를 넘어 뒤를 자른 줄이 있다 */
  hasShortenedTitle: boolean;
}

const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/u;
const BULLET = /^[-*•](?:\s+|$)/u;
// "1.5L 물"과 "12. 25. 치과"의 숫자는 번호가 아니다
const LIST_NUMBER = /^\d{1,2}(?:\)|\.(?!\d))(?!\s*\d{1,2}\.(?!\d))\s*/u;
const CHECKBOX = /^\[[ x]?\]\s*/iu;

function splitLines(text: string): string[] {
  return text
    .split(LINE_BREAK)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** 목록에서 옮긴 줄의 글머리표를 뺀다("- [ ] 우유" → "우유"). 글머리표만 있는 줄은 빈 글이다 */
export function createTitleWithoutListMarker(line: string): string {
  return line.trim().replace(BULLET, '').replace(LIST_NUMBER, '').replace(CHECKBOX, '').trim();
}

/** 제목은 한 줄이다. 줄마다 나누지 않을 때 글자를 잃지 않게 줄을 빈칸으로 잇는다 */
export function createSingleLineTitle(text: string): string {
  return LINE_BREAK.test(text) ? splitLines(text).join(' ') : text;
}

/** 붙여넣은 글을 할 일 제목으로 나눈다. 할 일이 되는 줄이 둘보다 적으면 나눌 것이 없어 null이다 */
export function findPastedTodoTitles(text: string): PastedTodoTitles | null {
  const lines = splitLines(text)
    .map(createTitleWithoutListMarker)
    .filter((line) => line !== '');
  if (lines.length < 2) {
    return null;
  }
  const taken = lines.slice(0, TODO_BATCH_LIMITS.MAX_TODOS);

  return {
    titles: taken.map((line) => truncateGraphemes(line, TODO_LIMITS.TITLE_MAX_LENGTH).trimEnd()),
    lineCount: lines.length,
    hasShortenedTitle: taken.some((line) => TODO_LIMITS.TITLE_MAX_LENGTH < line.length),
  };
}
