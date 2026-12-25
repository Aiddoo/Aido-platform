import blackCatLocked from '@assets/images/cat-badge/cat-badge-black-cat-locked.webp';
import blackCat from '@assets/images/cat-badge/cat-badge-black-cat.webp';
import creamCatLocked from '@assets/images/cat-badge/cat-badge-cream-cat-locked.webp';
import creamCat from '@assets/images/cat-badge/cat-badge-cream-cat.webp';
import defaultCatLocked from '@assets/images/cat-badge/cat-badge-default-locked.webp';
import defaultCat from '@assets/images/cat-badge/cat-badge-default.webp';
import orangeTabbyLocked from '@assets/images/cat-badge/cat-badge-orange-tabby-locked.webp';
import orangeTabby from '@assets/images/cat-badge/cat-badge-orange-tabby.webp';
import russianBlueLocked from '@assets/images/cat-badge/cat-badge-russian-blue-locked.webp';
import russianBlue from '@assets/images/cat-badge/cat-badge-russian-blue.webp';
import scottishFoldLocked from '@assets/images/cat-badge/cat-badge-scottish-fold-locked.webp';
import scottishFold from '@assets/images/cat-badge/cat-badge-scottish-fold.webp';
import siameseLocked from '@assets/images/cat-badge/cat-badge-siamese-locked.webp';
import siamese from '@assets/images/cat-badge/cat-badge-siamese.webp';
import tuxedoCatLocked from '@assets/images/cat-badge/cat-badge-tuxedo-cat-locked.webp';
import tuxedoCat from '@assets/images/cat-badge/cat-badge-tuxedo-cat.webp';
import whiteCatLocked from '@assets/images/cat-badge/cat-badge-white-cat-locked.webp';
import whiteCat from '@assets/images/cat-badge/cat-badge-white-cat.webp';
import type { ImageSourcePropType } from 'react-native';

import { type CatBadge, CatBadgePolicy } from '../domains/cat-badge.model';

/** 그림에 목표 수가 그려져 있다. 서버의 목표가 바뀌면 그림도 함께 바꾼다 */
const CATS = {
  // 앱 아이콘 화면의 "기본"은 고르는 말이라, 만나는 고양이를 부를 때는 이름을 따로 쓴다
  default: {
    nameKey: 'achievement:catBadges.defaultName',
    metImage: defaultCat,
    lockedImage: defaultCatLocked,
  },
  scottish_fold: {
    nameKey: 'appIcon:icons.scottishFold',
    metImage: scottishFold,
    lockedImage: scottishFoldLocked,
  },
  orange_tabby: {
    nameKey: 'appIcon:icons.orangeTabby',
    metImage: orangeTabby,
    lockedImage: orangeTabbyLocked,
  },
  black_cat: {
    nameKey: 'appIcon:icons.blackCat',
    metImage: blackCat,
    lockedImage: blackCatLocked,
  },
  white_cat: {
    nameKey: 'appIcon:icons.whiteCat',
    metImage: whiteCat,
    lockedImage: whiteCatLocked,
  },
  siamese: {
    nameKey: 'appIcon:icons.siamese',
    metImage: siamese,
    lockedImage: siameseLocked,
  },
  russian_blue: {
    nameKey: 'appIcon:icons.russianBlue',
    metImage: russianBlue,
    lockedImage: russianBlueLocked,
  },
  cream_cat: {
    nameKey: 'appIcon:icons.creamCat',
    metImage: creamCat,
    lockedImage: creamCatLocked,
  },
  tuxedo_cat: {
    nameKey: 'appIcon:icons.tuxedoCat',
    metImage: tuxedoCat,
    lockedImage: tuxedoCatLocked,
  },
} as const satisfies Record<
  CatBadge['id'],
  { nameKey: string; metImage: ImageSourcePropType; lockedImage: ImageSourcePropType }
>;

const GOAL_KEYS = {
  RECORDED_WEEKS: 'achievement:catBadges.goal.recordedWeeks',
  PERFECT_WEEKS: 'achievement:catBadges.goal.perfectWeeks',
  STREAK_WEEKS: 'achievement:catBadges.goal.streakWeeks',
  COMPLETED_TODOS: 'achievement:catBadges.goal.completedTodos',
} as const satisfies Record<CatBadge['goalType'], string>;

const REMAINING_KEYS = {
  RECORDED_WEEKS: 'achievement:catBadges.remaining.recordedWeeks',
  PERFECT_WEEKS: 'achievement:catBadges.remaining.perfectWeeks',
  STREAK_WEEKS: 'achievement:catBadges.remaining.streakWeeks',
  COMPLETED_TODOS: 'achievement:catBadges.remaining.completedTodos',
} as const satisfies Record<CatBadge['goalType'], string>;

/** 만난 고양이는 색이 있는 배지, 아직이면 그림자다 */
export function getCatBadgeImage(badge: CatBadge): ImageSourcePropType {
  const { metImage, lockedImage } = CATS[badge.id];
  return CatBadgePolicy.isAchieved(badge) ? metImage : lockedImage;
}

export function getCatBadgeNameKey(badge: CatBadge) {
  return CATS[badge.id].nameKey;
}

/** `count`로 `targetCount`를 넘긴다 */
export function getCatBadgeGoalKey(badge: CatBadge) {
  return GOAL_KEYS[badge.goalType];
}

/** `count`로 남은 수를 넘긴다 */
export function getCatBadgeRemainingKey(badge: CatBadge) {
  // 첫 주간 기록은 할 일을 하나만 끝내도 생긴다. "주간 배지 1개 더"보다 할 일로 말해야 처음 쓰는 사람이 안다
  if (badge.goalType === 'RECORDED_WEEKS' && badge.targetCount === 1) {
    return 'achievement:catBadges.remaining.firstRecord' as const;
  }
  return REMAINING_KEYS[badge.goalType];
}
