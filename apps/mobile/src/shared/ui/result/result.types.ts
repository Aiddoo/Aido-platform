import type { ReactNode } from 'react';

import type { VStackProps } from '../v-stack/v-stack.types';

export interface ResultProps extends Omit<VStackProps, 'children'> {
  /** 무엇이 없거나 못 불러왔는지 보여 주는 그림. `inline`이면 `size="block"`을 준다 */
  icon: ReactNode;
  title: string;
  description?: string | undefined;
  /** 다음에 할 일 하나. 둘이면 `Button`과 `TextButton`을 함께 넣는다 */
  button?: ReactNode;
  /** `inline`은 카드·시트 안이나 키보드가 올라온 검색 */
  placement?: 'screen' | 'inline';
  /** 헤더와 이 안내 사이에 있는 탭·검색칸의 높이 */
  offsetTop?: number;
}
