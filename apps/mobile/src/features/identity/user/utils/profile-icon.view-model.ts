import { PROFILE_ICON_KEYS } from '@aido/api/vocabulary';
import defaultProfileIconImage from '@assets/images/profile-icons/default.webp';
import { PROFILE_ICONS } from '@src/shared/constants/profile-icons';
import type { MascotCoat } from '@src/shared/ui';
import { keyBy } from 'es-toolkit';
import type { ImageSourcePropType } from 'react-native';

const ICONS_BY_KEY: Readonly<Record<string, { preview: ImageSourcePropType }>> = keyBy(
  PROFILE_ICONS,
  (icon) => icon.key,
);

const DEFAULT_ICON: ImageSourcePropType = defaultProfileIconImage;

/** 예전 앱에서 올린 사진은 주소로 남아 있다 */
function isPhotoUrl(profileImage: string): boolean {
  return /^https?:\/\//i.test(profileImage);
}

/** 프로필에서 고른 고양이. 고르지 않았거나 모르는 키면 기본 고양이이고, 올린 사진이면 고양이가 없어 null이다 */
export function findMascotCoat(profileImage: string | null): MascotCoat | null {
  if (profileImage != null && isPhotoUrl(profileImage)) {
    return null;
  }
  return PROFILE_ICON_KEYS.find((key) => key === profileImage) ?? 'default';
}

/** profileImage 값(아이콘 키 | URL | null)을 Image source로 변환 */
export function getProfileIconSource(profileImage: string | null): ImageSourcePropType {
  if (profileImage == null) {
    return DEFAULT_ICON;
  }

  const localIcon = ICONS_BY_KEY[profileImage];
  if (localIcon != null) {
    return localIcon.preview;
  }

  // 빈 문자열도 URL이 아니라 기본 아이콘이다
  return isPhotoUrl(profileImage) ? { uri: profileImage } : DEFAULT_ICON;
}
