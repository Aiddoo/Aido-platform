import { Text } from './text';
import type { HeadingProps } from './text.types';

/** 화면과 폼의 제목 */
export function H3(props: HeadingProps) {
  return <Text {...props} size="t2" weight="bold" accessibilityRole="header" />;
}

/** 시트·카드·빈 화면의 제목 */
export function H4(props: HeadingProps) {
  return <Text {...props} size="t3" weight="bold" accessibilityRole="header" />;
}
