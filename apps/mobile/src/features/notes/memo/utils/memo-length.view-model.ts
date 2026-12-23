import { MEMO_LIMITS } from '@aido/api/vocabulary';

import { memoFormSchema } from '../schemas/memo-form.schema';

/** 한도의 90%부터 글자 수를 보인다 */
const LENGTH_NOTICE_START = MEMO_LIMITS.MAX_CONTENT_LENGTH * 0.9;

type MemoLengthNotice = { type: 'none' } | { type: 'near' | 'over'; length: number };

/** 쓰는 글의 길이를 언제 알릴지. 넘었는지는 저장을 막는 폼 스키마가 정한다. 복원한 초안은 고치기 전이라 폼 칸 오류가 아직 없어 글로 묻는다 */
export function getMemoLengthNotice(content: string): MemoLengthNotice {
  const { length } = content.trim();
  if (length < LENGTH_NOTICE_START) {
    return { type: 'none' };
  }
  return { type: memoFormSchema.safeParse({ content }).success ? 'near' : 'over', length };
}
