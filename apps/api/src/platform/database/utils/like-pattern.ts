// LIKE·ILIKE의 와일드카드(%·_)와 이스케이프 문자를 글자 그대로 찾게 한다
function escapeLikeWildcards(fragment: string): string {
  return fragment.replaceAll(/[\\%_]/g, "\\$&");
}

export function containsPattern(fragment: string): string {
  return `%${escapeLikeWildcards(fragment)}%`;
}

export function startsWithPattern(fragment: string): string {
  return `${escapeLikeWildcards(fragment)}%`;
}
