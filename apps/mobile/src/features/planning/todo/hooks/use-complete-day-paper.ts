import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useUniwind } from 'uniwind';

/** 숫자가 다 한 날의 원 위에서 읽혀야 해, 어두운 화면에서는 카테고리 색을 더 남긴다 */
const PAPER_RATIO = { light: 0.72, dark: 0.62 } as const;

/** 한 해 보기에서 다 한 날의 원을 옅게 하는 바탕색과 그 비율. 실 결도 이 색이다 */
export function useCompleteDayPaper() {
  const { theme } = useUniwind();
  const color = useResolvedColor('text-overlay');

  return [color, PAPER_RATIO[theme === 'dark' ? 'dark' : 'light']] as const;
}
