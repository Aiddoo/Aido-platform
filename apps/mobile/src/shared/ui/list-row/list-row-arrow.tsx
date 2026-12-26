import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { cn } from '@src/shared/utils/cn';

import { ArrowRightIcon } from '../icon/icons';

const ARROW_ICON_SIZE = 18;

/** 누르면 다음 화면이 열리는 줄·카드 끝의 화살표 */
export function ListRowArrow({ isLoading = false }: { isLoading?: boolean }) {
  const fontScaledSize = useFontScaledSize();
  const arrowSize = fontScaledSize(ARROW_ICON_SIZE);

  return (
    <ArrowRightIcon
      width={arrowSize}
      height={arrowSize}
      colorClassName={cn('text-muted', isLoading && 'text-track')}
    />
  );
}
