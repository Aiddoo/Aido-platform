import { Image } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import type { BadgeType } from '../domains/weekly-achievement.model';
import { getBadgeImage } from '../utils/weekly-badge.view-model';

const SIZE_PT = { small: 48, large: 88 } as const;
const LOCKED_OPACITY = 0.4;

interface BadgeIconProps extends Omit<
  ComponentProps<typeof Image>,
  'source' | 'style' | 'contentFit'
> {
  type: BadgeType;
  size?: keyof typeof SIZE_PT;
  /** 아직 받지 않은 배지는 흐리게 보인다 */
  isLocked?: boolean;
}

export function BadgeIcon({ type, size = 'small', isLocked = false, ...props }: BadgeIconProps) {
  const dimension = SIZE_PT[size];

  return (
    <Image
      source={getBadgeImage(type)}
      style={{ width: dimension, height: dimension, opacity: isLocked ? LOCKED_OPACITY : 1 }}
      contentFit="contain"
      {...props}
    />
  );
}
