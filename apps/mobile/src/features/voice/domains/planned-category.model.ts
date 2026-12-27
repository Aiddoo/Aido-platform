import type { TodoCategory } from '@src/features/planning/category/domains/todo-category.model';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { isOptimisticId } from '@src/shared/domains/optimistic-id.model';
import { maxBy } from 'es-toolkit';

/** 카테고리를 가릴 때 보는 것. 기기에 받아 둔 내 카테고리와 할 일이다 */
export interface CategoryClues {
  categories: readonly TodoCategory[];
  todos: readonly Todo[];
}

/** 이모지와 문장부호를 떼고 띄어쓰기와 대소문자를 맞춘다. 말에는 이모지가 없다 */
function toPlainWords(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

/** 한글 두 글자부터는 "업무에", "운동하기"처럼 뒤에 붙는 말까지 같은 낱말로 본다 */
const KOREAN_STEM = /\p{Script=Hangul}{2}$/u;

function saysName(title: string, name: string): boolean {
  if (name === '') {
    return false;
  }
  return KOREAN_STEM.test(name)
    ? ` ${title}`.includes(` ${name}`)
    : ` ${title} `.includes(` ${name} `);
}

/**
 * 제목에 맞는 내 카테고리. 이름을 말했으면 그것이고(여럿이면 가장 긴 이름), 아니면 전에 같은 제목을 넣어 둔 곳이다.
 * 근거가 없으면 고르지 않는다
 */
export function findMatchingCategoryId(
  title: string,
  { categories, todos }: CategoryClues,
): number | null {
  const words = toPlainWords(title);
  // 서버가 id를 주기 전의 카테고리에는 저장할 수 없다
  const candidates = categories
    .filter(({ id }) => !isOptimisticId(id))
    .map(({ id, name }) => ({ id, name: toPlainWords(name) }));
  const named = maxBy(
    candidates.filter(({ name }) => saysName(words, name)),
    ({ name }) => name.length,
  );
  if (named != null) {
    return named.id;
  }
  const sameTitle = todos.find(
    (todo) =>
      toPlainWords(todo.title) === words && candidates.some(({ id }) => id === todo.category.id),
  );
  return sameTitle?.category.id ?? null;
}
