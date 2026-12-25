/** 목록 한 쪽의 크기. 출시 앱이 이 범위로 요청하므로 줄이지 않는다 */
export const PAGE_SIZE = {
  DEFAULT: 20,
  /** 사람마다 프로필을 붙이는 목록(친구·콕·응원·차단·댓글·알림함)의 상한 */
  SOCIAL_MAX: 50,
  MAX: 200,
} as const;
