/** 카테고리 이름 길이(앞뒤 공백 제외). 요청 검증·DB 칸·앱 입력 자르기가 같은 값을 쓴다 */
export const TODO_CATEGORY_LIMITS = {
  NAME_MAX_LENGTH: 50,
} as const;

/** 사용자가 고르는 카테고리 그림의 key. DB enum이 이 순서를 그대로 쓰므로 새 값은 끝에 더한다 */
export const TODO_CATEGORY_ICONS = [
  "bone",
  "cat",
  "paw",
  "yarn",
  "bell",
  "bowl",
  "can",
  "milk",
  "box",
  "mouse",
  "wand",
  "comb",
] as const;
export type TodoCategoryIcon = (typeof TODO_CATEGORY_ICONS)[number];

export const hexColorRegex = /^#[0-9A-Fa-f]{6}$/;
export const REORDER_POSITIONS = ["before", "after"] as const;
export type ReorderPosition = (typeof REORDER_POSITIONS)[number];

/** 카테고리를 지울 때 안의 할 일 처리: 다른 카테고리로 옮기거나 카테고리와 함께 지운다. */
export const CATEGORY_TODO_HANDLINGS = ["move", "delete"] as const;
export type CategoryTodoHandling = (typeof CATEGORY_TODO_HANDLINGS)[number];

/** 삭제 결과의 처리. none은 옮기거나 지울 할 일·진행 중 반복이 없었다는 뜻이다. */
export const CATEGORY_TODO_HANDLING_RESULTS = [...CATEGORY_TODO_HANDLINGS, "none"] as const;
export type CategoryTodoHandlingResult = (typeof CATEGORY_TODO_HANDLING_RESULTS)[number];
