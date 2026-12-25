/** 얼굴의 한 변. 실은 글자 크기를 따라 바뀌지 않는 이 값에만 맞춘다 */
export const TODO_COMMENT_AVATAR_PT = { comment: 36, reply: 28 } as const;

const PAGE_PADDING_PT = 16;
export const TODO_COMMENT_AVATAR_GAP_PT = 12;

/** 줄의 왼쪽과 위 여백. 답글은 댓글의 글이 시작하는 자리에서 시작한다 */
export const TODO_COMMENT_ROW_INSET = {
  comment: { left: PAGE_PADDING_PT, top: 12 },
  reply: {
    left: PAGE_PADDING_PT + TODO_COMMENT_AVATAR_PT.comment + TODO_COMMENT_AVATAR_GAP_PT,
    top: 8,
  },
} as const;

/** 답글 더 보기·숨기기 줄의 높이. 글자가 커져도 그대로다 */
export const MORE_REPLIES_ROW_HEIGHT_PT = 44;

/** 얼굴 안으로 들어가 겹치는 길이. 얼굴이 실 위에 그려져 틈도 겹친 선도 보이지 않는다 */
const THREAD_OVERLAP_PT = 1;
/** 더 보기 글자 앞에서 실이 멈추는 틈 */
const THREAD_LABEL_GAP_PT = 6;

const { comment, reply } = TODO_COMMENT_ROW_INSET;

/** 댓글 얼굴의 아래에서 나와 답글 얼굴의 왼쪽에 닿는 실의 자리 */
export const TODO_COMMENT_THREAD = {
  x: comment.left + TODO_COMMENT_AVATAR_PT.comment / 2,
  top: comment.top + TODO_COMMENT_AVATAR_PT.comment - THREAD_OVERLAP_PT,
  reply: {
    toX: reply.left + THREAD_OVERLAP_PT,
    y: reply.top + TODO_COMMENT_AVATAR_PT.reply / 2,
  },
  moreReplies: {
    toX: reply.left - THREAD_LABEL_GAP_PT,
    y: MORE_REPLIES_ROW_HEIGHT_PT / 2,
  },
} as const;
