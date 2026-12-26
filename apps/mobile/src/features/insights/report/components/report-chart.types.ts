import type { VStack } from '@src/shared/ui';
import type { ComponentProps } from 'react';
import type { AccessibilityValue } from 'react-native';

/** 리포트 그래프는 모두 이 모양으로 쓴다. 고른 칸은 쓰는 쪽이 갖고, 바깥 간격과 testID는 그대로 넘긴다 */
export interface ReportChartProps<Value> extends Omit<
  ComponentProps<typeof VStack>,
  'children' | 'gap'
> {
  values: readonly Value[];
  /** 칸마다의 이름. 축에 쓰고 스크린 리더가 고른 칸을 읽는다 */
  labels: readonly string[];
  selectedIndex: number | null;
  onSelectedIndexChange: (index: number) => void;
  accessibilityLabel: string;
  /** 고른 칸을 읽는 말. 비우면 그 칸의 이름을 읽는다 */
  accessibilityValue?: AccessibilityValue;
}
