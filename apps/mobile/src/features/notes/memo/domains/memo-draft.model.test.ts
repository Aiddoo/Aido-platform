import { createMemo } from '../__tests__/memo.fixtures';
import { MemoDraftPolicy } from './memo-draft.model';

describe('MemoDraftPolicy', () => {
  describe('isUnsaved', () => {
    it.each([
      ['저장한 메모가 하나도 없는 글', '회의 안건', [], true],
      ['저장한 메모와 다른 글', '장보기 우유', [createMemo({ content: '장보기' })], true],
      ['저장한 메모와 같은 글', '장보기', [createMemo({ content: '장보기' })], false],
      ['앞뒤 공백만 다른 글', '  장보기\n', [createMemo({ content: '장보기' })], false],
      [
        '여러 메모 가운데 하나와 같은 글',
        '빨래',
        [createMemo({ id: 1, content: '장보기' }), createMemo({ id: 2, content: '빨래' })],
        false,
      ],
      ['빈 글', '', [], false],
      ['공백뿐인 글', ' \n ', [], false],
    ])('%s의 저장하지 않음 여부를 가른다', (_name, content, memos, expected) => {
      // When
      const result = MemoDraftPolicy.isUnsaved({ content }, memos);

      // Then
      expect(result).toBe(expected);
    });
  });
});
