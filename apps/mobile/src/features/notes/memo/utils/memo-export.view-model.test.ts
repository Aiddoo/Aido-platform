import '@src/shared/i18n/init';
import { toInstant } from '@src/shared/date/instant';

import { createMemo } from '../__tests__/memo.fixtures';
import { formatMemoExport } from './memo-export.view-model';

const OPTIONS = {
  exportedAt: toInstant('2026-12-26T03:00:00.000Z'),
  context: { locale: 'ko-KR', timezone: 'Asia/Seoul' },
} as const;

describe('formatMemoExport', () => {
  it('저장한 메모를 차례대로 적고 저장하지 않은 글은 끝에 따로 적는다', () => {
    // Given
    const memoExport = {
      memos: [
        createMemo({ id: 2, content: '여행 준비\n- 여권', isPinned: true }),
        // 서울에서는 날짜가 하루 넘어간다
        createMemo({ id: 1, content: '장보기', createdAt: toInstant('2025-12-31T20:00:00.000Z') }),
      ],
      unsavedDrafts: [{ content: '쓰다 만 글' }],
    };

    // When
    const text = formatMemoExport(memoExport, OPTIONS);

    // Then
    expect(text).toBe(
      [
        '아이두 메모',
        '2026년 12월 26일에 내보냈어요',
        '',
        '[1] 2026년 11월 6일 · 고정한 메모',
        '여행 준비',
        '- 여권',
        '',
        '[2] 2026년 1월 1일',
        '장보기',
        '',
        '[저장하지 않은 메모]',
        '쓰다 만 글',
        '',
      ].join('\n'),
    );
  });
});
