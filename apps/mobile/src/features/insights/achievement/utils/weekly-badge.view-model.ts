import almostImage from '@assets/images/weekly-badge/weekly-badge-almost.webp';
import completedImage from '@assets/images/weekly-badge/weekly-badge-completed.webp';
import perfectImage from '@assets/images/weekly-badge/weekly-badge-perfect.webp';
import type { ImageSourcePropType } from 'react-native';

import type { BadgeType } from '../domains/weekly-achievement.model';

const WEEKLY_BADGES = {
  perfect: {
    nameKey: 'badgeNames.perfect',
    meaningKey: 'badgeMeanings.perfect',
    image: perfectImage,
  },
  almost: { nameKey: 'badgeNames.almost', meaningKey: 'badgeMeanings.almost', image: almostImage },
  completed: {
    nameKey: 'badgeNames.completed',
    meaningKey: 'badgeMeanings.completed',
    image: completedImage,
  },
} as const satisfies Record<
  BadgeType,
  { nameKey: string; meaningKey: string; image: ImageSourcePropType }
>;

export function getBadgeNameKey(badgeType: BadgeType) {
  return WEEKLY_BADGES[badgeType].nameKey;
}

/** 어떤 주에 받는 배지인지 */
export function getBadgeMeaningKey(badgeType: BadgeType) {
  return WEEKLY_BADGES[badgeType].meaningKey;
}

export function getBadgeImage(badgeType: BadgeType): ImageSourcePropType {
  return WEEKLY_BADGES[badgeType].image;
}
