import { MEMO_LIMITS } from '@aido/api/vocabulary';

/** 한도의 90%부터 글자 수를 보인다 */
const LENGTH_NOTICE_START = MEMO_LIMITS.MAX_CONTENT_LENGTH * 0.9;

type MemoLengthNotice = { type: 'none' } | { type: 'near' | 'over'; length: number };

/** 쓰는 글의 길이를 언제 알릴지. 저장할 때처럼 앞뒤 공백을 뺀 길이로 센다 */
export function getMemoLengthNotice(content: string): MemoLengthNotice {
  const { length } = content.trim();
  if (length < LENGTH_NOTICE_START) {
    return { type: 'none' };
  }
  return { type: length <= MEMO_LIMITS.MAX_CONTENT_LENGTH ? 'near' : 'over', length };
}
