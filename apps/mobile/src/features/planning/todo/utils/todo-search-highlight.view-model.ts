import { escapeRegExp } from 'es-toolkit';

interface TitlePart {
  text: string;
  isMatch: boolean;
}

/** 제목을 검색어와 같은 글과 나머지로 나눈다. 서버처럼 대소문자를 가리지 않는다 */
export function splitTitleBySearchTerm(title: string, term: string): TitlePart[] {
  // 괄호로 묶은 구분자는 나눈 결과의 홀수 자리에 남는다
  return title
    .split(new RegExp(`(${escapeRegExp(term)})`, 'giu'))
    .map((text, index) => ({ text, isMatch: index % 2 === 1 }))
    .filter(({ text }) => text !== '');
}
