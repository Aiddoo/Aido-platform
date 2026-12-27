export interface TextRun {
  text: string;
  isUnderlined?: boolean;
  isHighlighted?: boolean;
  testID?: string;
}

/** 줄바꿈 위치에서만 나눈다. 줄바꿈이 없는 run은 앞뒤 run과 같은 줄에 남는다 */
export function splitRunsIntoLines(runs: readonly TextRun[]): TextRun[][] {
  const lines: TextRun[][] = [[]];

  for (const run of runs) {
    for (const [index, text] of run.text.split('\n').entries()) {
      if (index > 0) {
        lines.push([]);
      }
      lines.at(-1)?.push({ ...run, text });
    }
  }

  return lines;
}

// 줄바꿈 없는 공백(U+00A0)은 빈칸이 아니라 단어 안 글자로 본다. 날짜("12월 23일")가 두 줄로 갈라지지 않는다
const WORD_SEPARATOR = /([^\S\u00A0]+)/;
const WORD_SEPARATOR_ONLY = /^[^\S\u00A0]+$/;

export function splitRunsIntoWords(runs: readonly TextRun[]): TextRun[][] {
  const words: TextRun[][] = [[]];

  for (const run of runs) {
    for (const text of run.text.split(WORD_SEPARATOR)) {
      if (WORD_SEPARATOR_ONLY.test(text)) {
        words.push([]);
      } else if (text !== '') {
        words.at(-1)?.push({ ...run, text });
      }
    }
  }

  return words.filter((word) => word.length > 0);
}

export function splitWords(text: string): string[] {
  return text.split(/\s+/).filter((word) => word.length > 0);
}
