import { MEMO_LIMITS } from '@aido/api/vocabulary';

import { memoFormSchema } from '../schemas/memo-form.schema';
import { getMemoLengthNotice } from './memo-length.view-model';

const MAX = MEMO_LIMITS.MAX_CONTENT_LENGTH;

describe('getMemoLengthNotice', () => {
  it.each([
    {
      title: '한도의 90%보다 짧으면 알리지 않는다',
      content: '가'.repeat(MAX * 0.9 - 1),
      type: 'none',
    },
    { title: '한도의 90%부터 글자 수를 알린다', content: '가'.repeat(MAX * 0.9), type: 'near' },
    { title: '한도까지는 저장할 수 있다', content: '가'.repeat(MAX), type: 'near' },
    { title: '한도를 한 글자 넘으면 넘었다고 알린다', content: '가'.repeat(MAX + 1), type: 'over' },
    {
      title: '앞뒤 공백은 저장할 때처럼 세지 않는다',
      content: ` ${'가'.repeat(MAX)}\n`,
      type: 'near',
    },
  ])('$title', ({ content, type }) => {
    // When
    const notice = getMemoLengthNotice(content);

    // Then
    expect(notice.type).toBe(type);
    expect(memoFormSchema.safeParse({ content }).success).toBe(type !== 'over');
  });
});
