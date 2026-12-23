import type { ReactNode } from 'react';
import type { ViewProps } from 'react-native';

import type { ButtonProps } from '../button/button.types';

export interface ResultProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  button?: ReactNode;
  /** 하늘·사진처럼 밝은 글자가 필요한 배경 위에서는 `onSky` */
  tone?: 'neutral' | 'onSky';
  className?: string;
  testID?: ViewProps['testID'];
}

export interface ResultButtonProps extends Omit<ButtonProps, 'size' | 'display'> {}
