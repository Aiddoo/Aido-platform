interface ResultOffsetInput {
  windowHeight: number;
  /** 상태 표시줄까지 더한 헤더 높이 */
  headerHeight: number;
  /** 헤더와 안내 사이에 있는 것의 높이 */
  offsetTop: number;
}

/** 그림·제목·버튼 묶음의 가운데가 화면 가운데보다 조금 위에 온다 */
const OFFSET_RATIO = 0.25;
const MIN_OFFSET = 16;

/** 탭이 있든 없든 그림이 화면의 같은 높이에 오게 한다 */
export function getResultOffset({ windowHeight, headerHeight, offsetTop }: ResultOffsetInput) {
  return Math.max(MIN_OFFSET, (windowHeight - headerHeight) * OFFSET_RATIO - offsetTop);
}
