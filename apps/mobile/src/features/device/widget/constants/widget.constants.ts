/** snapshot에 담는 할 일 수 상한(큰 위젯 기준). 저장된 snapshot도 같은 수로 읽어야 처음 모양으로 돌아가지 않는다 */
export const WIDGET_TOP_TODOS_LIMIT = 10;

/** 이름은 네이티브 클래스 이름이다. 바꾸면 사용자가 홈 화면에 둔 위젯이 사라진다 */
export const ANDROID_WIDGET_DEFINITIONS = [
  { name: 'AidoTodaySummary', kind: 'today', size: 'small' },
  { name: 'AidoTodayList', kind: 'today', size: 'medium' },
  { name: 'AidoTodayLarge', kind: 'today', size: 'large' },
  { name: 'AidoCalendar', kind: 'calendar', size: 'small' },
  { name: 'AidoCalendarWide', kind: 'calendar', size: 'medium' },
] as const;
export type AndroidWidgetSize = (typeof ANDROID_WIDGET_DEFINITIONS)[number]['size'];

export const ANDROID_WIDGET_NAVIGATION_ACTION = 'AIDO_WIDGET_NAVIGATE';

/** 목적지를 저장한 위젯이 앱을 앞으로 부르기만 하는 주소. 화면이 없고 `+native-intent`가 받는다 */
export const ANDROID_WIDGET_WAKE_PATH = 'widget-wake';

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
  },
} as const;

/** 주황 판 위의 글자와 흰 버튼. 밝은 화면과 어두운 화면에서 같다 */
export const WIDGET_ON_HERO_COLORS = {
  text: '#FFFFFF',
  button: '#FFFFFF',
  buttonIcon: '#B8330F',
} as const;
