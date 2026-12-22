import { range } from 'es-toolkit';

import {
  createSingleLineTitle,
  createTitleWithoutListMarker,
  findPastedTodoTitles,
} from './pasted-todo-titles.model';

function createLines(count: number): string {
  return range(1, count + 1)
    .map((order) => `할 일 ${order}`)
    .join('\n');
}

describe('createTitleWithoutListMarker', () => {
  it.each([
    { line: '- 우유', title: '우유' },
    { line: '* 우유', title: '우유' },
    { line: '• 우유', title: '우유' },
    { line: '1. 우유', title: '우유' },
    { line: '10) 우유', title: '우유' },
    { line: '3.우유', title: '우유' },
    { line: '[ ] 우유', title: '우유' },
    { line: '[] 우유', title: '우유' },
    { line: '- [x] 우유', title: '우유' },
    { line: '  1. [ ] 우유  ', title: '우유' },
    { line: '2. 3시 회의', title: '3시 회의' },
    { line: '-', title: '' },
    { line: '[ ]', title: '' },
  ])('글머리표를 뺀다: "$line" → "$title"', ({ line, title }) => {
    // When
    const result = createTitleWithoutListMarker(line);

    // Then
    expect(result).toBe(title);
  });

  it.each([
    '우유',
    '-5도 확인',
    '1.5L 물 사기',
    '12.25 여행',
    '12. 25. 치과',
    '2026. 1. 3. 이사',
    '10:30 회의',
    '[중요] 보고서',
    '*중요* 보고서',
  ])('글머리표가 아닌 기호와 숫자는 그대로 둔다: "%s"', (line) => {
    // When
    const result = createTitleWithoutListMarker(line);

    // Then
    expect(result).toBe(line);
  });
});

describe('createSingleLineTitle', () => {
  it('줄바꿈이 없으면 쓰는 중인 앞뒤 빈칸까지 그대로 둔다', () => {
    // When
    const title = createSingleLineTitle(' 우유 사기 ');

    // Then
    expect(title).toBe(' 우유 사기 ');
  });

  it('여러 줄은 글자를 버리지 않고 빈칸 하나로 잇는다', () => {
    // When
    const title = createSingleLineTitle('- 우유\r\n\n  - 계란\n');

    // Then
    expect(title).toBe('- 우유 - 계란');
  });
});

describe('findPastedTodoTitles', () => {
  it('빈 줄과 글머리표를 빼고 줄마다 제목 하나로 나눈다', () => {
    // When
    const pasted = findPastedTodoTitles('- 우유\r\n\n1. 계란\n-\n[ ] 두부\n');

    // Then
    expect(pasted).toEqual({
      titles: ['우유', '계란', '두부'],
      lineCount: 3,
      hasShortenedTitle: false,
    });
  });

  it.each([
    { name: '한 줄', text: '우유 사기' },
    { name: '끝에 줄바꿈이 붙은 한 줄', text: '우유 사기\n' },
    { name: '글자가 있는 줄이 하나뿐인 여러 줄', text: '\n우유 사기\n-\n' },
    { name: '빈 글', text: '' },
  ])('$name은 나누지 않는다', ({ text }) => {
    // When
    const pasted = findPastedTodoTitles(text);

    // Then
    expect(pasted).toBeNull();
  });

  it.each([
    { lineCount: 2, titleCount: 2 },
    { lineCount: 9, titleCount: 9 },
    { lineCount: 10, titleCount: 10 },
    { lineCount: 11, titleCount: 10 },
  ])('$lineCount줄이면 앞에서부터 $titleCount개를 담는다', ({ lineCount, titleCount }) => {
    // When
    const pasted = findPastedTodoTitles(createLines(lineCount));

    // Then
    // 한 번에 만드는 한도는 10개다. 넘었는지 알 수 있게 줄 수는 그대로 준다
    expect(pasted?.titles).toHaveLength(titleCount);
    expect(pasted?.titles.at(-1)).toBe(`할 일 ${titleCount}`);
    expect(pasted?.lineCount).toBe(lineCount);
  });

  it.each([
    { length: 199, titleLength: 199, hasShortenedTitle: false },
    { length: 200, titleLength: 200, hasShortenedTitle: false },
    { length: 201, titleLength: 200, hasShortenedTitle: true },
  ])('$length자인 줄은 $titleLength자까지 담는다', ({ length, titleLength, hasShortenedTitle }) => {
    // When
    const pasted = findPastedTodoTitles(`${'가'.repeat(length)}\n우유`);

    // Then
    expect(pasted?.titles[0]).toHaveLength(titleLength);
    expect(pasted?.hasShortenedTitle).toBe(hasShortenedTitle);
  });
});
