import { CATEGORY_COLOR } from '@src/shared/constants/category-colors';

/** 만들기와 고치기에서 바로 고르는 색. 여섯 칸 두 줄에서 마지막 칸은 색 직접 고르기다 */
export const CATEGORY_COLOR_OPTIONS = [
  CATEGORY_COLOR.coral,
  CATEGORY_COLOR.peach,
  CATEGORY_COLOR.red,
  CATEGORY_COLOR.orange,
  CATEGORY_COLOR.green,
  CATEGORY_COLOR.teal,
  CATEGORY_COLOR.blue,
  CATEGORY_COLOR.indigo,
  CATEGORY_COLOR.violet,
  CATEGORY_COLOR.pink,
  CATEGORY_COLOR.gray,
] as const;

export const DEFAULT_CATEGORY_COLOR = CATEGORY_COLOR.coral;
