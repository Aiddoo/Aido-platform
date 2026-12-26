/** 말을 고르며 내는 소리. 뜻이 있는 말("그거", "아이")은 낱말 전체가 같지 않아 남는다. */
const FILLER_WORD = /^(?:[음흠]+|어+|아+|에+|저기요?|그러니까|u+m+|u+h+|h+m+|e+r+m?|a+h+|o+h+)$/iu;
// "ㅋㅋ"처럼 자모만 적힌 것은 말한 내용이 아니다
const WORD_SEPARATOR = /[^\p{L}\p{N}\p{M}]+|[\u3131-\u318E]+/u;

/**
 * AI에 물을 말이 있는지. 기호나 군말뿐이면 누가 읽어도 할 일이 없어 부르지 않는다.
 * 한 글자 할 일("약")과 다른 언어는 판단하지 않고 AI에 맡긴다.
 */
export function hasSpokenContent(text: string): boolean {
  return text.split(WORD_SEPARATOR).some((word) => /\p{L}/u.test(word) && !FILLER_WORD.test(word));
}
