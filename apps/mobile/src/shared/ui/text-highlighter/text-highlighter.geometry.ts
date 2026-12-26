export interface TextRange {
  start: number;
  end: number;
}

interface TextLine {
  text: string;
  x: number;
  y: number;
  height: number;
}

/** 한 줄 안에서 칠할 글 한 조각. 줄이 바뀌는 글은 줄마다 나뉜다 */
export interface HighlightSegment {
  key: string;
  line: TextLine;
  text: string;
  /** 줄 처음부터 이 조각의 끝까지. 두 폭을 빼 조각의 왼쪽을 구한다. 끝 공백은 폭에 들지 않아 앞 글만 재면 어긋난다 */
  textFromLineStart: string;
}

/** 공백만 사이에 둔 글("내일 3시")은 한 번에 칠한다. 따로 칠하면 맞닿은 끝이 겹쳐 진해진다 */
export function mergeAdjacentRanges(text: string, ranges: readonly TextRange[]): TextRange[] {
  const merged: TextRange[] = [];

  for (const range of ranges) {
    if (range.end <= range.start) {
      continue;
    }
    const previous = merged.at(-1);
    if (previous != null && text.slice(previous.end, range.start).trim() === '') {
      merged[merged.length - 1] = { start: previous.start, end: range.end };
    } else {
      merged.push(range);
    }
  }

  return merged;
}

export function findHighlightSegments(
  lines: readonly TextLine[],
  ranges: readonly TextRange[],
): HighlightSegment[] {
  return ranges.flatMap((range, rangeIndex) => {
    let lineStart = 0;
    return lines.flatMap((line, lineIndex) => {
      const start = Math.max(range.start - lineStart, 0);
      const text = line.text.slice(start, Math.max(range.end - lineStart, 0)).trimEnd();
      lineStart += line.text.length;
      return text === ''
        ? []
        : [
            {
              key: `${rangeIndex}-${lineIndex}`,
              line,
              text,
              textFromLineStart: line.text.slice(0, start) + text,
            },
          ];
    });
  });
}
