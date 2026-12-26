import type { TextInputProps } from 'react-native';

/** 입력 칸이 함께 쓰는 색. uniwind는 네이티브에서 `placeholder:` 클래스를 버려 안내 글자 색도 prop으로 준다 */
export const FIELD_COLOR_PROPS = {
  // 흰 칸에서 gray-5는 1.88:1이라 읽기 어렵다
  placeholderTextColorClassName: 'accent-gray-7 dark:accent-gray-6',
  // Android는 이 색을 그대로 칠해 고른 글자가 안 읽힌다(iOS는 스스로 옅게 한다)
  selectionColorClassName: 'accent-main android:accent-main/30',
  selectionHandleColorClassName: 'accent-main',
  cursorColorClassName: 'accent-main',
} as const satisfies Partial<TextInputProps>;
