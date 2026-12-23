import { createTodoComment, createTodoCommentThread } from '../__tests__/todo-comment.fixtures';
import {
  expandThread,
  getCollapsedHiddenReplyCount,
  getReplyFooter,
} from './todo-comment-replies.view-model';

function threadWithReplies(count: number) {
  return createTodoCommentThread({ comment: createTodoComment({ replyCount: count }) });
}

describe('답글 아래 줄', () => {
  it('답글을 올려 펼친 묶음은 모두 불러와도 숨기기를 보이지 않는다', () => {
    // Given
    const thread = threadWithReplies(3);

    // When
    const footer = getReplyFooter(thread, {
      loadedCount: 3,
      hasNextPage: false,
      expansion: { isExpanded: true, source: 'auto' },
    });

    // Then
    expect(footer).toBe('none');
  });

  it('사용자가 펼친 묶음은 모두 불러오면 숨기기를 보인다', () => {
    // Given
    const thread = threadWithReplies(3);

    // When
    const footer = getReplyFooter(thread, {
      loadedCount: 3,
      hasNextPage: false,
      expansion: { isExpanded: true, source: 'user' },
    });

    // Then
    expect(footer).toBe('hide');
  });

  it('답글이 하나뿐이면 접어도 같은 모습이라 숨기기를 보이지 않는다', () => {
    // Given
    const thread = threadWithReplies(1);

    // When
    const footer = getReplyFooter(thread, {
      loadedCount: 1,
      hasNextPage: false,
      expansion: { isExpanded: true, source: 'user' },
    });

    // Then
    expect(footer).toBe('none');
  });

  it('다음 페이지에 남은 답글이 있으면 펼친 방식과 관계없이 더 보기를 보인다', () => {
    // Given
    const thread = threadWithReplies(12);

    // When
    const footers = (['user', 'auto'] as const).map((source) =>
      getReplyFooter(thread, {
        loadedCount: 10,
        hasNextPage: true,
        expansion: { isExpanded: true, source },
      }),
    );

    // Then
    expect(footers).toEqual(['viewMore', 'viewMore']);
  });

  it('사용자가 펼친 묶음은 답글을 올려도 사용자 펼침으로 남는다', () => {
    // Given
    const expandedByUser = { isExpanded: true, source: 'user' } as const;

    // When
    const expansion = expandThread(expandedByUser, 'auto');

    // Then
    expect(expansion).toBe(expandedByUser);
  });

  it('접혀 있거나 처음 보는 묶음은 답글을 올리면 자동 펼침이 된다', () => {
    // Given
    const collapsedByUser = { isExpanded: false, source: 'user' } as const;

    // When
    const expansions = [expandThread(collapsedByUser, 'auto'), expandThread(null, 'auto')];

    // Then
    expect(expansions).toEqual([
      { isExpanded: true, source: 'auto' },
      { isExpanded: true, source: 'auto' },
    ]);
  });
});

describe('getCollapsedHiddenReplyCount', () => {
  it('대표 답글이 있으면 서버가 센 숨은 답글 수를 반환한다', () => {
    // Given
    // 답글 4개 중 대표 1개를 보여 3개가 숨는다
    const thread = createTodoCommentThread({ comment: createTodoComment({ replyCount: 4 }) });

    // When
    const result = getCollapsedHiddenReplyCount(thread);

    // Then
    expect(result).toBe(3);
  });

  it('대표 답글이 없으면 답글 전체가 숨은 수다', () => {
    // Given
    const thread = createTodoCommentThread({
      comment: createTodoComment({ replyCount: 2 }),
      previewReply: null,
    });

    // When
    const result = getCollapsedHiddenReplyCount(thread);

    // Then
    expect(result).toBe(2);
  });

  it('대표 답글 하나뿐이면 숨은 답글이 없다', () => {
    // Given
    // 답글 1개 - 대표 1개 = 0
    const thread = createTodoCommentThread({ comment: createTodoComment({ replyCount: 1 }) });

    // When
    const result = getCollapsedHiddenReplyCount(thread);

    // Then
    expect(result).toBe(0);
  });
});
