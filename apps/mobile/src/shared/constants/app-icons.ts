import type { ProfileIconKey } from '@aido/api/vocabulary';
import black_cat from '@assets/images/app-icons/black-cat.webp';
import cream_cat from '@assets/images/app-icons/cream-cat.webp';
import defaultIcon from '@assets/images/app-icons/default.webp';
import orange_tabby from '@assets/images/app-icons/orange-tabby.webp';
import russian_blue from '@assets/images/app-icons/russian-blue.webp';
import scottish_fold from '@assets/images/app-icons/scottish-fold.webp';
import siamese from '@assets/images/app-icons/siamese.webp';
import tuxedo_cat from '@assets/images/app-icons/tuxedo-cat.webp';
import white_cat from '@assets/images/app-icons/white-cat.webp';
import type { ImageSourcePropType } from 'react-native';

import { PROFILE_ICONS } from './profile-icons';

const PREVIEWS = {
  default: defaultIcon,
  scottish_fold,
  orange_tabby,
  black_cat,
  white_cat,
  siamese,
  russian_blue,
  cream_cat,
  tuxedo_cat,
} as const satisfies Record<ProfileIconKey, ImageSourcePropType>;

/** 고양이의 순서와 이름은 프로필 사진과 같고 그림만 홈 화면 아이콘이다 */
export const APP_ICONS = PROFILE_ICONS.map(({ key, labelKey }) => ({
  key,
  labelKey,
  preview: PREVIEWS[key],
}));
