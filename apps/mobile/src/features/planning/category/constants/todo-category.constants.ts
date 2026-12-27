export const CATEGORY_COLORS = [
  '#FF6B43',
  '#FFB3B3',
  '#FF6B6B',
  '#FF922B',
  '#FCC419',
  '#94D82D',
  '#51CF66',
  '#20C997',
  '#22B8CF',
  '#339AF0',
  '#5C7CFA',
  '#7950F2',
  '#BE4BDB',
  '#F06595',
  '#868E96',
  '#2F9E44',
] as const;

/** 만들기와 고치기에서 바로 고르는 색. 여섯 칸 두 줄에서 마지막 칸은 색 직접 고르기다 */
export const CATEGORY_COLOR_OPTIONS = [
  '#FF6B43',
  '#FFB3B3',
  '#FF6B6B',
  '#FF922B',
  '#51CF66',
  '#20C997',
  '#339AF0',
  '#5C7CFA',
  '#7950F2',
  '#F06595',
  '#868E96',
] as const satisfies readonly (typeof CATEGORY_COLORS)[number][];

export const DEFAULT_CATEGORY_COLOR = CATEGORY_COLORS[0];
