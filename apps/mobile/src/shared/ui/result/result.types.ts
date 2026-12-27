import type { ReactNode } from 'react';
import type { ViewProps } from 'react-native';

export interface ResultProps {
  title: string;
  /** 제목만으로 알 수 없는 사실이 있을 때만 준다 */
  description?: string;
  /** 다음에 할 일 하나. 둘이면 `Button`과 `TextButton`을 함께 넣는다 */
  button?: ReactNode;
  /** 못 찾았거나 못 불러왔을 때는 실이 끊긴 그림이다 */
  pose?: 'seated' | 'disconnected';
  /** `inline`은 카드·시트 안이나 키보드가 올라온 검색 */
  placement?: 'screen' | 'inline';
  /** 헤더와 이 안내 사이에 있는 탭·검색칸의 높이 */
  offsetTop?: number;
  /** 하늘처럼 늘 어두운 배경 위에서는 `onSky` */
  tone?: 'neutral' | 'onSky';
  className?: string;
  testID?: ViewProps['testID'];
}
