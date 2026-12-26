/** 위젯에 담는 할 일 수 상한. 가장 큰 위젯이 보이는 줄보다 넉넉하다 */
export const WIDGET_TOP_TODOS_LIMIT = 10;

export const WIDGET_BRAND_COLOR = '#FF6B43';

/** 카테고리 색으로 채운 도장 위의 체크 */
export const WIDGET_CHECK_COLORS = { onDark: '#FFFFFF', onLight: '#1F1F1F' } as const;

/**
 * 위젯 색. 위젯은 CSS 변수를 읽지 못해 global.css 토큰과 같은 값을 적는다(`widget-palette-contract.test.ts`).
 * iOS 위젯은 격리된 함수라 같은 값을 그 안에 한 번 더 적는다
 */
export const WIDGET_PALETTES = {
  light: {
    paper: '#FFFFFF',
    ink: '#1F1F1F',
    muted: '#6B6965',
    hero: '#FB5A31',
    /** 달력의 오늘. 작은 흰 숫자가 읽히게 판보다 진하다 */
    today: '#B8330F',
    band: '#FFE1D6',
    bandInk: '#B8330F',
    fill: '#F1EFED',
    line: '#EEECE9',
    dotPast: '#E3DFD9',
    dotUpcoming: '#F0EEEA',
    dotComplete: '#FF6038',
    dotToday: '#DC451A',
  },
  dark: {
    paper: '#242322',
    ink: '#F7F7F6',
    muted: '#ADAAA6',
    hero: '#D8451F',
    today: '#D8451F',
    band: '#5B2D1E',
    bandInk: '#FF9474',
    fill: '#302E2D',
    line: '#3A3735',
    dotPast: '#4A4643',
    dotUpcoming: '#34312F',
    dotComplete: '#FF6038',
    dotToday: '#DC451A',
  },
} as const;

/** 주황 판 위의 글자와 흰 버튼. 밝은 화면과 어두운 화면에서 같다 */
export const WIDGET_ON_HERO_COLORS = {
  text: '#FFFFFF',
  button: '#FFFFFF',
  buttonIcon: '#B8330F',
} as const;
